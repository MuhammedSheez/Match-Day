'use strict';

const crypto = require('node:crypto');
const { db, transaction } = require('./db');

const SEASON_SLUG = 'season-01';
const SEASON_NAME = 'Matchday Cup — Season 01';
const APP_REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SEASON_HOST_CODE_HASH = process.env.SEASON_HOST_CODE_HASH || '3bde675c5a67084eb5dc34363adcfc58fa17987584e0f572131502a493da73c6';

function nowISO() { return new Date().toISOString(); }
function uid(prefix) { return prefix + '_' + crypto.randomBytes(9).toString('hex'); }
function clean(value, max) { max = max || 200; return String(value == null ? '' : value).trim().slice(0, max); }
function bool(v) { return v ? 1 : 0; }
function httpError(status, message) { const err = new Error(message); err.status = status; return err; }

const MAX_AGE = 16;

function parseDateOnly(value) {
  var raw = clean(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  var d = new Date(raw + 'T00:00:00.000Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) return null;
  return d;
}

function parseReferenceDate(value) {
  var raw = clean(value, 40);
  if (!raw) return null;
  var t = Date.parse(raw);
  if (Number.isNaN(t)) return null;
  var d = new Date(t);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

function ageReferenceDate(season) {
  return parseReferenceDate(season && season.season_start_date)
    || new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z');
}

function ageOnDate(dob, reference) {
  var age = reference.getUTCFullYear() - dob.getUTCFullYear();
  var month = reference.getUTCMonth() - dob.getUTCMonth();
  if (month < 0 || (month === 0 && reference.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

function maxDobFor(reference) {
  var d = new Date(Date.UTC(reference.getUTCFullYear() - MAX_AGE, reference.getUTCMonth(), reference.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

function validateDateOfBirth(value, season, who) {
  var suffix = who ? (' for ' + who) : '';
  var dob = parseDateOnly(value);
  if (!dob) throw httpError(400, 'Enter a valid date of birth' + suffix + ' (YYYY-MM-DD).');
  if (dob.getTime() > Date.now()) throw httpError(400, 'Date of birth cannot be in the future' + suffix + '.');
  var reference = ageReferenceDate(season);
  if (ageOnDate(dob, reference) > MAX_AGE) {
    throw httpError(400, 'Players must be 16 or under on the tournament date' + suffix + '.');
  }
  return { dateOfBirth: dob.toISOString().slice(0, 10), age: ageOnDate(dob, reference) };
}

function validateLocation(nationality, residenceCity, who) {
  var suffix = who ? (' for ' + who) : '';
  var national = clean(nationality, 60).toLowerCase();
  var city = clean(residenceCity, 80).toLowerCase();
  if (national !== 'indian' && national !== 'india') {
    throw httpError(400, 'Players must be Indian' + suffix + '.');
  }
  if (city !== 'jeddah') {
    throw httpError(400, 'Players must reside in Jeddah' + suffix + '.');
  }
  return { nationality: 'Indian', residenceCity: 'Jeddah' };
}

const DEFAULT_ELIGIBILITY = 'Open to any Indian football player residing in Jeddah who is 16 or under on the tournament date, regardless of school. Players who are 17 or older on the tournament date are not eligible. Parent or guardian consent is required. Players from different schools may form a team together.';
const DEFAULT_RULES = 'Matchday Cup Season 01 is open to Indian football players residing in Jeddah who are 16 or under on the tournament date. Players may attend any school, and players from different schools can form a team together. A parent or guardian must consent to participation. Captains apply first; selected captains receive a private access code for squad submission. Respect referees, opponents and the schedule. The SAR 300 Champions\' Cash Prize is confirmed and independently funded. Venue, dates, registration fees and physical prizes will be announced once confirmed.';
const DEFAULT_PRIZE_TITLE = "Champions' Cash Prize";
const DEFAULT_PRIZE_NOTES = "SAR 300 Champions' Cash Prize, independently funded. No runner-up, top scorer or individual awards. The prize does not depend on participant entry fees.";
const DEFAULT_INVITATION_TAGLINE = '16 planned teams. 7-a-side football. One champion. Open to Indian players in Jeddah aged 16 or under.';
const DEFAULT_INVITATION_NOTE = 'Venue, dates, registration fees and physical prizes: to be announced.';

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}
/* Constant-time comparison for secrets. Hashing both sides first guarantees
   equal-length buffers, so the comparison never leaks a length or prefix. */
function safeEqual(a, b) {
  var left = crypto.createHash('sha256').update(String(a == null ? '' : a)).digest();
  var right = crypto.createHash('sha256').update(String(b == null ? '' : b)).digest();
  try {
    return crypto.timingSafeEqual(left, right);
  } catch (e) {
    return false;
  }
}
function randomCode(len) {
  len = len || 8;
  var out = '';
  for (var i = 0; i < len; i++) out += APP_REF_ALPHABET[crypto.randomInt(0, APP_REF_ALPHABET.length)];
  return out;
}
function makeReference() { return 'S01-' + randomCode(4) + '-' + randomCode(4); }
function makeCaptainCode() { return 'CAP-' + randomCode(4) + '-' + randomCode(4); }
function parseJson(value, fallback) {
  if (!value) return fallback;
  try { return JSON.parse(value); } catch (e) { return fallback; }
}

function legacySeasonUpgradeNeeded(row) {
  if (!row) return true;
  var cfg = parseJson(row.config_json, {});
  return /IISJ|born 2009|Grade 8/i.test(row.rules_text || '')
    || /IISJ|born 2009|Grade 8/i.test(row.eligibility_text || '')
    || row.prize_title === 'Champions prize'
    || (Number(row.prize_confirmed) === 0 && row.prize_amount === 'SAR 300')
    || /^Champions only\. Independently funded\./i.test(row.prize_notes || '')
    || /IISJ/i.test(cfg.invitationTagline || '')
    || cfg.invitationNote === 'Details are provisional until confirmed by the organiser.';
}

function upgradeLegacySeason(row) {
  if (!legacySeasonUpgradeNeeded(row)) return row;
  var cfg = parseJson(row.config_json, {});
  var next = Object.assign({}, row);
  if (/IISJ|born 2009|Grade 8/i.test(next.rules_text || '')) next.rules_text = DEFAULT_RULES;
  if (/IISJ|born 2009|Grade 8/i.test(next.eligibility_text || '')) next.eligibility_text = DEFAULT_ELIGIBILITY;
  if (next.prize_title === 'Champions prize') next.prize_title = DEFAULT_PRIZE_TITLE;
  if (/^Champions only\. Independently funded\./i.test(next.prize_notes || '')) next.prize_notes = DEFAULT_PRIZE_NOTES;
  if (next.prize_amount === 'SAR 300') next.prize_confirmed = 1;
  if (/IISJ/i.test(cfg.invitationTagline || '')) cfg.invitationTagline = DEFAULT_INVITATION_TAGLINE;
  if (cfg.invitationNote === 'Details are provisional until confirmed by the organiser.') cfg.invitationNote = DEFAULT_INVITATION_NOTE;
  db.prepare(`UPDATE seasons SET prize_title=?, prize_notes=?, prize_confirmed=?, rules_text=?, eligibility_text=?, config_json=?, updated_at=? WHERE id=?`)
    .run(next.prize_title, next.prize_notes, next.prize_confirmed, next.rules_text, next.eligibility_text, JSON.stringify(cfg), nowISO(), row.id);
  logSeasonAudit(row.id, 'system', 'Season eligibility updated', 'Updated to open Jeddah-wide U16 eligibility and confirmed SAR 300 cash prize.');
  return getSeasonById(row.id);
}

function ensureSeason() {
  var existing = db.prepare('SELECT * FROM seasons WHERE slug = ?').get(SEASON_SLUG);
  if (existing) return upgradeLegacySeason(existing);
  var now = nowISO();
  var season = {
    id: uid('season'),
    slug: SEASON_SLUG,
    name: SEASON_NAME,
    status: 'draft',
    published: 0,
    captain_portal_enabled: 0,
    payments_enabled: 0,
    applications_open: 0,
    show_sponsors: 0,
    show_ads: 0,
    team_limit: 16,
    min_players: 7,
    max_players: 9,
    application_fee_amount: '',
    application_fee_currency: 'SAR',
    registration_window_start: '',
    registration_window_end: '',
    season_start_date: '',
    format_summary: '16 captains, 4 groups of 4, top 2 qualify to Quarter-finals, then Semi-finals, then Final. 31 matches total.',
    prize_title: DEFAULT_PRIZE_TITLE,
    prize_amount: 'SAR 300',
    prize_notes: DEFAULT_PRIZE_NOTES,
    prize_confirmed: 1,
    rules_text: DEFAULT_RULES,
    eligibility_text: DEFAULT_ELIGIBILITY,
    schedule_notes: 'Schedule will be published after teams are confirmed.',
    sponsors_json: JSON.stringify([]),
    config_json: JSON.stringify({ adsContextualOnly: true, showAds: false }),
    created_at: now,
    updated_at: now
  };
  db.prepare(`INSERT INTO seasons (id, slug, name, status, published, captain_portal_enabled, payments_enabled, applications_open,
      show_sponsors, show_ads, team_limit, min_players, max_players, application_fee_amount, application_fee_currency,
      registration_window_start, registration_window_end, season_start_date, format_summary, prize_title, prize_amount,
      prize_notes, prize_confirmed, rules_text, eligibility_text, schedule_notes, sponsors_json, config_json, created_at, updated_at)
    VALUES (@id,@slug,@name,@status,@published,@captain_portal_enabled,@payments_enabled,@applications_open,
      @show_sponsors,@show_ads,@team_limit,@min_players,@max_players,@application_fee_amount,@application_fee_currency,
      @registration_window_start,@registration_window_end,@season_start_date,@format_summary,@prize_title,@prize_amount,
      @prize_notes,@prize_confirmed,@rules_text,@eligibility_text,@schedule_notes,@sponsors_json,@config_json,@created_at,@updated_at)`).run(season);
  logSeasonAudit(season.id, 'system', 'Season created', 'Season 01 default record created.');
  return getSeasonBySlug(SEASON_SLUG);
}

function getSeasonBySlug(slug) { return db.prepare('SELECT * FROM seasons WHERE slug = ?').get(slug) || null; }
function getSeasonById(id) { return db.prepare('SELECT * FROM seasons WHERE id = ?').get(id) || null; }

function logSeasonAudit(seasonId, actor, action, detail) {
  db.prepare('INSERT INTO season_audit (id, season_id, actor, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(uid('sa'), seasonId, clean(actor, 40) || 'system', clean(action, 80), clean(detail, 500), nowISO());
}

function countByStatus(seasonId) {
  var rows = db.prepare('SELECT status, COUNT(*) AS n FROM season_applications WHERE season_id = ? GROUP BY status').all(seasonId);
  var out = { pending: 0, approved: 0, waitlist: 0, rejected: 0, withdrawn: 0, needs_correction: 0 };
  for (var i = 0; i < rows.length; i++) out[rows[i].status] = rows[i].n;
  out.total = out.pending + out.approved + out.waitlist + out.rejected + out.withdrawn + out.needs_correction;
  return out;
}


function linkedTournamentView(season) {
  if (!season.linked_tournament_id) return null;
  const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(season.linked_tournament_id);
  if (!t) return null;
  const teamCount = db.prepare('SELECT COUNT(*) AS n FROM teams WHERE tournament_id = ?').get(t.id).n;
  const matchCount = db.prepare('SELECT COUNT(*) AS n FROM matches WHERE tournament_id = ?').get(t.id).n;
  return {
    name: t.name,
    publicCode: t.public_code,
    status: t.status,
    format: t.format,
    teamCount: teamCount,
    matchCount: matchCount
  };
}

function seasonConfig(season) {
  var cfg = parseJson(season.config_json, {});
  return {
    adsContextualOnly: cfg.adsContextualOnly !== false,
    showAds: Boolean(cfg.showAds),
    applicationsEverOpened: cfg.applicationsEverOpened === true,
    venue: clean(cfg.venue, 160) || '',
    invitationEnabled: cfg.invitationEnabled !== false,
    invitationHeadline: clean(cfg.invitationHeadline, 120) || 'The inaugural Matchday Cup',
    invitationTagline: clean(cfg.invitationTagline, 240) || DEFAULT_INVITATION_TAGLINE,
    invitationNote: clean(cfg.invitationNote, 240) || DEFAULT_INVITATION_NOTE
  };
}

function invitationSettings(season) {
  var config = seasonConfig(season);
  return {
    enabled: config.invitationEnabled,
    headline: config.invitationHeadline,
    tagline: config.invitationTagline,
    note: config.invitationNote
  };
}

function publicSeasonView(season) {
  season = ensureSeason();
  var config = seasonConfig(season);
  var counts = countByStatus(season.id);
  var sponsors = season.show_sponsors ? parseJson(season.sponsors_json, []) : [];
  var announcements = db.prepare("SELECT id, title, body, created_at, updated_at FROM season_announcements WHERE season_id = ? AND published = 1 AND audience = 'public' ORDER BY created_at DESC LIMIT 10").all(season.id);
  var spotsLeft = Math.max(0, Number(season.team_limit || 16) - counts.approved);
  var canApply = Boolean(season.published && season.applications_open && season.status !== 'completed' && season.status !== 'cancelled');
  var invitation = invitationSettings(season);
  var reference = ageReferenceDate(season);
  var everOpened = config.applicationsEverOpened || Boolean(season.applications_open) || counts.total > 0;
  var applicationsPhase = canApply ? 'open'
    : ((!season.published || season.status === 'draft')
      ? 'soon'
      : ((everOpened || ['locked', 'in_progress', 'completed', 'cancelled'].indexOf(season.status) !== -1) ? 'closed' : 'soon'));
  return {
    slug: season.slug,
    name: season.name,
    status: season.status,
    published: Boolean(season.published),
    applicationsOpen: Boolean(season.applications_open),
    applicationsPhase: applicationsPhase,
    captainPortalEnabled: Boolean(season.captain_portal_enabled),
    paymentsEnabled: Boolean(season.payments_enabled),
    showSponsors: Boolean(season.show_sponsors),
    showAds: Boolean(season.show_ads && !season.payments_enabled),
    teamLimit: Number(season.team_limit || 16),
    minPlayers: Number(season.min_players || 7),
    maxPlayers: Number(season.max_players || 9),
    applicationFeeAmount: season.application_fee_amount || '',
    applicationFeeCurrency: season.application_fee_currency || 'SAR',
    registrationWindowStart: season.registration_window_start || '',
    registrationWindowEnd: season.registration_window_end || '',
    seasonStartDate: season.season_start_date || '',
    venue: config.venue,
    formatSummary: season.format_summary || '',
    tournament: linkedTournamentView(season),
    prize: {
      title: season.prize_title || DEFAULT_PRIZE_TITLE,
      amount: season.prize_amount || 'SAR 300',
      notes: season.prize_notes || DEFAULT_PRIZE_NOTES,
      confirmed: Boolean(season.prize_confirmed)
    },
    eligibility: {
      maxAge: MAX_AGE,
      ageReferenceDate: reference.toISOString().slice(0, 10),
      ageReferenceProvisional: !parseReferenceDate(season.season_start_date),
      maxDob: maxDobFor(reference)
    },
    rulesText: season.rules_text || '',
    eligibilityText: season.eligibility_text || '',
    scheduleNotes: season.schedule_notes || '',
    sponsors: sponsors,
    counts: { approved: counts.approved, pending: counts.pending, waitlist: counts.waitlist, spotsLeft: spotsLeft },
    canApply: canApply,
    invitation: {
      enabled: invitation.enabled,
      headline: invitation.headline,
      tagline: invitation.tagline,
      note: invitation.note,
      provisional: !season.prize_confirmed || ['in_progress', 'completed'].indexOf(season.status) === -1
    },
    announcements: announcements
  };
}

function hostSettings(season) {
  return {
    slug: season.slug,
    name: season.name,
    status: season.status,
    published: Boolean(season.published),
    applicationsOpen: Boolean(season.applications_open),
    captainPortalEnabled: Boolean(season.captain_portal_enabled),
    paymentsEnabled: Boolean(season.payments_enabled),
    showSponsors: Boolean(season.show_sponsors),
    showAds: Boolean(season.show_ads),
    teamLimit: Number(season.team_limit || 16),
    minPlayers: Number(season.min_players || 7),
    maxPlayers: Number(season.max_players || 9),
    applicationFeeAmount: season.application_fee_amount || '',
    registrationWindowStart: season.registration_window_start || '',
    registrationWindowEnd: season.registration_window_end || '',
    seasonStartDate: season.season_start_date || '',
    venue: seasonConfig(season).venue,
    formatSummary: season.format_summary || '',
    prizeTitle: season.prize_title || '',
    prizeAmount: season.prize_amount || '',
    prizeNotes: season.prize_notes || '',
    prizeConfirmed: Boolean(season.prize_confirmed),
    rulesText: season.rules_text || '',
    eligibilityText: season.eligibility_text || '',
    scheduleNotes: season.schedule_notes || '',
    linkedPublicCode: season.linked_public_code || '',
    sponsors: parseJson(season.sponsors_json, []),
    invitation: invitationSettings(season)
  };
}

function serializeApplicationForHost(row) {
  var season = getSeasonById(row.season_id);
  var dob = parseDateOnly(row.date_of_birth);
  return {
    id: row.id,
    reference: row.reference,
    fullName: row.full_name,
    dateOfBirth: row.date_of_birth || '',
    school: row.school || '',
    age: dob ? ageOnDate(dob, ageReferenceDate(season)) : null,
    nationality: row.nationality || '',
    residenceCity: row.residence_city || '',
    phone: row.phone,
    email: row.email || '',
    guardianName: row.guardian_name || '',
    guardianPhone: row.guardian_phone || '',
    guardianConfirmed: Boolean(row.guardian_confirmed),
    teamName: row.team_name,
    preferredRole: row.preferred_role || '',
    experience: row.experience || '',
    notes: row.notes || '',
    eligibilityConfirmed: Boolean(row.eligibility_confirmed),
    status: row.status,
    reviewNote: row.review_note || '',
    paymentStatus: row.payment_status,
    paymentNote: row.payment_note || '',
    teamId: row.team_id || null,
    squadLocked: Boolean(row.squad_locked),
    squadSubmittedAt: row.squad_submitted_at || '',
    playerCount: Number(row.player_count || 0),
    captainCodeIssued: Boolean(row.captain_code_hash),
    captainCodeExpiresAt: row.captain_code_expires_at || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function hostSeasonView(season) {
  var base = publicSeasonView(season);
  var applications = db.prepare(
    "SELECT a.*, s.locked AS squad_locked, s.submitted_at AS squad_submitted_at, " +
    "(SELECT COUNT(*) FROM season_players p WHERE p.squad_id = s.id) AS player_count " +
    "FROM season_applications a LEFT JOIN season_squads s ON s.application_id = a.id " +
    "WHERE a.season_id = ? " +
    "ORDER BY CASE a.status WHEN 'pending' THEN 0 WHEN 'needs_correction' THEN 1 WHEN 'waitlist' THEN 2 WHEN 'approved' THEN 3 WHEN 'rejected' THEN 4 ELSE 5 END, a.created_at DESC"
  ).all(season.id).map(serializeApplicationForHost);
  var audit = db.prepare('SELECT * FROM season_audit WHERE season_id = ? ORDER BY created_at DESC LIMIT 30').all(season.id);
  var squads = db.prepare(
    "SELECT a.id AS application_id, a.reference, a.team_name, a.full_name AS captain_name, a.status, a.payment_status, " +
    "s.locked, s.submitted_at, s.updated_at, (SELECT COUNT(*) FROM season_players p WHERE p.squad_id = s.id) AS player_count " +
    "FROM season_applications a LEFT JOIN season_squads s ON s.application_id = a.id " +
    "WHERE a.season_id = ? AND a.status = 'approved' ORDER BY a.team_name COLLATE NOCASE"
  ).all(season.id);
  return Object.assign({}, base, { settings: hostSettings(season), applications: applications, audit: audit, squads: squads, allCounts: countByStatus(season.id), analytics: seasonAnalytics(season.id) });
}


function getApplicationById(id) {
  return db.prepare('SELECT * FROM season_applications WHERE id = ?').get(id) || null;
}
function getApplicationByReference(seasonId, reference) {
  return db.prepare('SELECT * FROM season_applications WHERE season_id = ? AND UPPER(reference) = UPPER(?)').get(seasonId, clean(reference, 40)) || null;
}

function validateApplication(body, season) {
  var fullName = clean(body.fullName, 80);
  var dateOfBirth = clean(body.dateOfBirth, 10);
  var school = clean(body.school, 120);
  var location = validateLocation(body.nationality, body.residenceCity, 'the captain');
  var phone = clean(body.phone, 30);
  var email = clean(body.email, 120);
  var guardianName = clean(body.guardianName, 80);
  var guardianPhone = clean(body.guardianPhone, 30);
  var teamName = clean(body.teamName, 60);
  var preferredRole = clean(body.preferredRole, 40);
  var experience = clean(body.experience, 500);
  var notes = clean(body.notes, 500);
  var guardianConfirmed = body.guardianConfirmed === true;
  var eligibilityConfirmed = body.eligibilityConfirmed === true;
  if (fullName.length < 2) throw httpError(400, 'Enter the captain full name.');
  var dob = validateDateOfBirth(dateOfBirth, season, 'the captain');
  if (phone.replace(/[^0-9+]/g,'').length < 7) throw httpError(400, 'Enter a valid captain phone number.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Enter a valid email address.');
  if (guardianName.length < 2) throw httpError(400, 'Enter a parent/guardian name.');
  if (guardianPhone.replace(/[^0-9+]/g,'').length < 7) throw httpError(400, 'Enter a valid guardian phone number.');
  if (!guardianConfirmed) throw httpError(400, 'Parent/guardian consent confirmation is required.');
  if (!eligibilityConfirmed) throw httpError(400, 'Please confirm the Season 01 eligibility requirements.');
  if (teamName.length < 2) throw httpError(400, 'Enter a team name.');
  return { fullName: fullName, dateOfBirth: dob.dateOfBirth, school: school, nationality: location.nationality, residenceCity: location.residenceCity, phone: phone, email: email, guardianName: guardianName, guardianPhone: guardianPhone, guardianConfirmed: 1, teamName: teamName, preferredRole: preferredRole, experience: experience, notes: notes, eligibilityConfirmed: 1 };
}

function submitApplication(body) {
  var season = ensureSeason();
  if (!season.published || !season.applications_open) throw httpError(400, 'Captain applications are not open right now.');
  var data = validateApplication(body, season);
  var duplicate = db.prepare(
    "SELECT id, reference, status FROM season_applications WHERE season_id = ? AND (LOWER(team_name) = LOWER(?) OR REPLACE(REPLACE(phone,' ',''),'-','') = REPLACE(REPLACE(?,' ',''),'-','')) LIMIT 1"
  ).get(season.id, data.teamName, data.phone);
  if (duplicate) throw httpError(409, 'An application for this team or phone already exists (' + duplicate.reference + '). Contact the organizer if you need help.');

  var now = nowISO();
  var app = {
    id: uid('sapp'),
    season_id: season.id,
    reference: makeReference(),
    full_name: data.fullName,
    date_of_birth: data.dateOfBirth,
    school: data.school,
    nationality: data.nationality,
    residence_city: data.residenceCity,
    grade: '',
    section: '',
    phone: data.phone,
    email: data.email,
    guardian_name: data.guardianName,
    guardian_phone: data.guardianPhone,
    guardian_confirmed: data.guardianConfirmed,
    team_name: data.teamName,
    preferred_role: data.preferredRole,
    experience: data.experience,
    notes: data.notes,
    eligibility_confirmed: data.eligibilityConfirmed,
    status: 'pending',
    review_note: '',
    captain_code_hash: null,
    captain_code_issued_at: null,
    captain_code_expires_at: null,
    captain_session_hash: null,
    captain_session_expires_at: null,
    captain_last_login_at: null,
    payment_status: 'not_required',
    payment_note: '',
    team_id: null,
    created_at: now,
    updated_at: now
  };
  db.prepare(`INSERT INTO season_applications (id, season_id, reference, full_name, date_of_birth, school, nationality, residence_city, grade, section, phone, email, guardian_name, guardian_phone,
      guardian_confirmed, team_name, preferred_role, experience, notes, eligibility_confirmed, status, review_note,
      captain_code_hash, captain_code_issued_at, captain_code_expires_at, captain_session_hash, captain_session_expires_at,
      captain_last_login_at, payment_status, payment_note, team_id, created_at, updated_at)
    VALUES (@id,@season_id,@reference,@full_name,@date_of_birth,@school,@nationality,@residence_city,@grade,@section,@phone,@email,@guardian_name,@guardian_phone,
      @guardian_confirmed,@team_name,@preferred_role,@experience,@notes,@eligibility_confirmed,@status,@review_note,
      @captain_code_hash,@captain_code_issued_at,@captain_code_expires_at,@captain_session_hash,@captain_session_expires_at,
      @captain_last_login_at,@payment_status,@payment_note,@team_id,@created_at,@updated_at)`).run(app);
  logSeasonAudit(season.id, 'public', 'Captain application submitted', app.reference + ' — ' + app.team_name);
  return { reference: app.reference, teamName: app.team_name, status: app.status };
}


function requireSeasonAdmin(req) {
  var key = process.env.SEASON_ADMIN_KEY;
  var provided = clean(req.headers['x-season-admin-key'], 200);
  if (key && provided && safeEqual(provided, key)) return { actor: 'admin-key' };
  var seasonHostCode = clean(req.headers['x-season-host-code'], 80).toUpperCase();
  if (seasonHostCode && safeEqual(sha256(seasonHostCode), SEASON_HOST_CODE_HASH)) return { actor: 'season-host' };
  // Deliberately no tournament-host fallback: a public tournament host code
  // must never grant access to Season 01 applications or applicant PII.
  throw httpError(401, 'Season 01 host access required. Sign in through the private Season 01 host board.');
}

function updateSeasonSettings(body, actor) {
  var season = ensureSeason();
  var config = seasonConfig(season);
  var configIn = body.invitation && typeof body.invitation === 'object' ? body.invitation : {};
  if (body.venue !== undefined) config.venue = clean(body.venue, 160);
  if (configIn.enabled !== undefined) config.invitationEnabled = Boolean(configIn.enabled);
  if (configIn.headline !== undefined) config.invitationHeadline = clean(configIn.headline, 120) || 'The inaugural Matchday Cup';
  if (configIn.tagline !== undefined) config.invitationTagline = clean(configIn.tagline, 240) || DEFAULT_INVITATION_TAGLINE;
  if (configIn.note !== undefined) config.invitationNote = clean(configIn.note, 240) || DEFAULT_INVITATION_NOTE;
  var linkedPublicCode = season.linked_public_code || '';
  var linkedTournamentId = season.linked_tournament_id || null;
  if (body.linkedPublicCode !== undefined) {
    var codeIn = clean(body.linkedPublicCode, 40).toUpperCase();
    if (!codeIn) {
      linkedPublicCode = '';
      linkedTournamentId = null;
    } else {
      var linked = db.prepare('SELECT id FROM tournaments WHERE public_code = ?').get(codeIn);
      if (!linked) throw httpError(400, 'No tournament found with that public code.');
      linkedPublicCode = codeIn;
      linkedTournamentId = linked.id;
    }
  }
  var next = {
    status: ['draft','open','locked','in_progress','completed','cancelled'].indexOf(body.status) !== -1 ? body.status : season.status,
    published: body.published === undefined ? season.published : bool(body.published),
    applications_open: body.applicationsOpen === undefined ? season.applications_open : bool(body.applicationsOpen),
    captain_portal_enabled: body.captainPortalEnabled === undefined ? season.captain_portal_enabled : bool(body.captainPortalEnabled),
    payments_enabled: body.paymentsEnabled === undefined ? season.payments_enabled : bool(body.paymentsEnabled),
    show_sponsors: body.showSponsors === undefined ? season.show_sponsors : bool(body.showSponsors),
    show_ads: body.showAds === undefined ? season.show_ads : bool(body.showAds),
    team_limit: Number(body.teamLimit === undefined ? (season.team_limit || 16) : body.teamLimit),
    min_players: Number(body.minPlayers === undefined ? (season.min_players || 7) : body.minPlayers),
    max_players: Number(body.maxPlayers === undefined ? (season.max_players || 9) : body.maxPlayers),
    application_fee_amount: clean(body.applicationFeeAmount, 40),
    registration_window_start: clean(body.registrationWindowStart, 40),
    registration_window_end: clean(body.registrationWindowEnd, 40),
    season_start_date: clean(body.seasonStartDate, 40),
    format_summary: clean(body.formatSummary, 1000),
    prize_title: clean(body.prizeTitle, 120) || DEFAULT_PRIZE_TITLE,
    prize_amount: clean(body.prizeAmount, 60),
    prize_notes: clean(body.prizeNotes, 500),
    prize_confirmed: body.prizeConfirmed === undefined ? season.prize_confirmed : bool(body.prizeConfirmed),
    rules_text: clean(body.rulesText, 6000),
    eligibility_text: clean(body.eligibilityText, 3000),
    schedule_notes: clean(body.scheduleNotes, 2000),
    linked_public_code: linkedPublicCode,
    linked_tournament_id: linkedTournamentId,
    config_json: JSON.stringify(config),
    sponsors_json: JSON.stringify(Array.isArray(body.sponsors) ? body.sponsors.slice(0, 20).map(function(s){ return { name: clean(s.name, 60), url: clean(s.url, 200), note: clean(s.note, 120) }; }).filter(function(s){ return s.name; }) : parseJson(season.sponsors_json, [])),
    updated_at: nowISO()
  };
  config.applicationsEverOpened = config.applicationsEverOpened || Boolean(next.applications_open) || Boolean(season.applications_open);
  next.config_json = JSON.stringify(config);
  if (!Number.isInteger(next.team_limit) || next.team_limit < 2 || next.team_limit > 64) throw httpError(400, 'Team limit must be a whole number between 2 and 64.');
  if (!Number.isInteger(next.min_players) || next.min_players < 1 || next.min_players > 30) throw httpError(400, 'Minimum players must be a whole number between 1 and 30.');
  if (next.max_players !== 9) next.max_players = 9;
  if (next.min_players > next.max_players) throw httpError(400, 'Minimum players cannot be greater than maximum players.');
  db.prepare(`UPDATE seasons SET status=@status,published=@published,applications_open=@applications_open,captain_portal_enabled=@captain_portal_enabled,
      payments_enabled=@payments_enabled,show_sponsors=@show_sponsors,show_ads=@show_ads,team_limit=@team_limit,min_players=@min_players,max_players=@max_players,
      application_fee_amount=@application_fee_amount,registration_window_start=@registration_window_start,registration_window_end=@registration_window_end,
      season_start_date=@season_start_date,format_summary=@format_summary,prize_title=@prize_title,prize_amount=@prize_amount,prize_notes=@prize_notes,
      prize_confirmed=@prize_confirmed,rules_text=@rules_text,eligibility_text=@eligibility_text,schedule_notes=@schedule_notes,
      linked_public_code=@linked_public_code,linked_tournament_id=@linked_tournament_id,config_json=@config_json,sponsors_json=@sponsors_json,updated_at=@updated_at
    WHERE id=@id`).run(Object.assign({}, next, { id: season.id }));
  logSeasonAudit(season.id, actor, 'Season settings updated', 'status=' + next.status + ', published=' + !!next.published + ', apps=' + !!next.applications_open);
  return getSeasonById(season.id);
}

function setApplicationStatus(id, status, note, actor) {
  var app = getApplicationById(id);
  if (!app) throw httpError(404, 'Application not found.');
  var allowed = ['pending','approved','waitlist','rejected','withdrawn','needs_correction'];
  if (allowed.indexOf(status) === -1) throw httpError(400, 'Invalid status.');
  var season = getSeasonById(app.season_id);
  if (status === 'approved') {
    var counts = countByStatus(season.id);
    var approvedOthers = counts.approved - (app.status === 'approved' ? 1 : 0);
    if (approvedOthers >= Number(season.team_limit || 16)) {
      throw httpError(409, 'Team limit reached. Move someone to waitlist/rejected or increase the limit first.');
    }
  }
  db.prepare('UPDATE season_applications SET status = ?, review_note = ?, updated_at = ? WHERE id = ?')
    .run(status, clean(note, 500), nowISO(), id);
  logSeasonAudit(app.season_id, actor, 'Application ' + status, app.reference + ' — ' + app.team_name + (note ? (' (' + clean(note,120) + ')') : ''));
  return getApplicationById(id);
}

function issueCaptainCode(id, actor) {
  var app = getApplicationById(id);
  if (!app) throw httpError(404, 'Application not found.');
  if (app.status !== 'approved') throw httpError(400, 'Approve the application before issuing a captain access code.');
  var code = makeCaptainCode();
  var now = nowISO();
  var expires = new Date(Date.now() + 1000*60*60*24*30).toISOString(); // 30 days
  db.prepare('UPDATE season_applications SET captain_code_hash=?, captain_code_issued_at=?, captain_code_expires_at=?, updated_at=? WHERE id=?')
    .run(sha256(code.toUpperCase()), now, expires, now, id);
  logSeasonAudit(app.season_id, actor, 'Captain code issued', app.reference + ' — ' + app.team_name);
  return { code: code, expiresAt: expires, reference: app.reference, teamName: app.team_name, captainName: app.full_name };
}

function revokeCaptainCode(id, actor) {
  var app = getApplicationById(id);
  if (!app) throw httpError(404, 'Application not found.');
  db.prepare('UPDATE season_applications SET captain_code_hash=NULL, captain_code_issued_at=NULL, captain_code_expires_at=NULL, captain_session_hash=NULL, captain_session_expires_at=NULL, updated_at=? WHERE id=?')
    .run(nowISO(), id);
  logSeasonAudit(app.season_id, actor, 'Captain code revoked', app.reference + ' — ' + app.team_name);
  return getApplicationById(id);
}


function captainLogin(body) {
  var season = ensureSeason();
  if (!season.captain_portal_enabled) throw httpError(403, 'The captain portal is not enabled yet.');
  var reference = clean(body.reference, 40).toUpperCase();
  var code = clean(body.code, 40).toUpperCase();
  if (!reference || !code) throw httpError(400, 'Enter your application reference and access code.');
  var app = getApplicationByReference(season.id, reference);
  if (!app || !app.captain_code_hash) throw httpError(401, 'Invalid reference or access code.');
  if (app.status !== 'approved') throw httpError(403, 'This application is not approved for captain access.');
  if (app.captain_code_expires_at && new Date(app.captain_code_expires_at).getTime() < Date.now()) throw httpError(401, 'This access code has expired. Contact the organizer.');
  if (!safeEqual(sha256(code), app.captain_code_hash)) throw httpError(401, 'Invalid reference or access code.');
  var sessionToken = 'SCS_' + randomCode(6) + '-' + randomCode(6) + '-' + randomCode(6);
  var sessionHash = sha256(sessionToken);
  var expires = new Date(Date.now() + 1000*60*60*24*14).toISOString();
  db.prepare('UPDATE season_applications SET captain_session_hash=?, captain_session_expires_at=?, captain_last_login_at=?, updated_at=? WHERE id=?')
    .run(sessionHash, expires, nowISO(), nowISO(), app.id);
  logSeasonAudit(season.id, 'captain', 'Captain portal login', app.reference + ' — ' + app.team_name);
  return { token: sessionToken, expiresAt: expires, applicationId: app.id };
}

function requireCaptain(req) {
  var token = clean(req.headers['x-captain-session'], 120);
  if (!token) throw httpError(401, 'Captain sign-in required.');
  var hash = sha256(token);
  var app = db.prepare('SELECT * FROM season_applications WHERE captain_session_hash = ?').get(hash);
  if (!app) throw httpError(401, 'Captain session is invalid. Please sign in again.');
  if (app.captain_session_expires_at && new Date(app.captain_session_expires_at).getTime() < Date.now()) throw httpError(401, 'Captain session expired. Please sign in again.');
  var season = getSeasonById(app.season_id);
  if (!season || !season.captain_portal_enabled) throw httpError(403, 'Captain portal is currently unavailable.');
  if (app.status !== 'approved') throw httpError(403, 'Captain access is not active for this application.');
  return { app: app, season: season };
}

function getSquad(applicationId) {
  return db.prepare('SELECT * FROM season_squads WHERE application_id = ?').get(applicationId) || null;
}

function getOrCreateSquad(applicationId, seasonId) {
  var squad = getSquad(applicationId);
  if (squad) return squad;
  var now = nowISO();
  var id = uid('squad');
  db.prepare('INSERT INTO season_squads (id, application_id, season_id, locked, submitted_at, updated_at) VALUES (?, ?, ?, 0, NULL, ?)')
    .run(id, applicationId, seasonId, now);
  return db.prepare('SELECT * FROM season_squads WHERE id = ?').get(id);
}

/* Read-only: a GET must never create rows (it would be lost on serverless
   storage and fails on a read-only filesystem). The row is created on save. */
function serializeSquad(app, season) {
  var squad = getSquad(app.id);
  var players = squad
    ? db.prepare('SELECT * FROM season_players WHERE squad_id = ? ORDER BY is_captain DESC, jersey_number IS NULL, jersey_number ASC, created_at ASC').all(squad.id)
      .map(function(p){ return { id: p.id, fullName: p.full_name, dateOfBirth: p.date_of_birth || '', school: p.school || '', nationality: p.nationality || '', residenceCity: p.residence_city || '', role: p.role || '', position: p.position || '', jerseyNumber: p.jersey_number, isCaptain: Boolean(p.is_captain), notes: p.notes || '' }; })
    : [];
  return {
    locked: squad ? Boolean(squad.locked) : false,
    submittedAt: squad ? (squad.submitted_at || '') : '',
    updatedAt: squad ? squad.updated_at : '',
    minPlayers: Number(season.min_players || 7),
    maxPlayers: Number(season.max_players || 9),
    players: players
  };
}

function captainFixtures(app, season) {
  if (!season.linked_tournament_id) return null;
  var t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(season.linked_tournament_id);
  if (!t) return null;
  var team = db.prepare('SELECT * FROM teams WHERE tournament_id = ? AND LOWER(name) = LOWER(?)').get(t.id, app.team_name);
  var teamMap = new Map();
  db.prepare('SELECT id, name FROM teams WHERE tournament_id = ?').all(t.id).forEach(function (row) { teamMap.set(row.id, row.name); });
  var venueMap = new Map();
  db.prepare('SELECT id, name FROM venues WHERE tournament_id = ?').all(t.id).forEach(function (row) { venueMap.set(row.id, row.name); });
  var rows;
  if (team) {
    rows = db.prepare("SELECT * FROM matches WHERE tournament_id = ? AND (team_a_id = ? OR team_b_id = ?) ORDER BY COALESCE(kickoff, '9999') ASC, created_at ASC").all(t.id, team.id, team.id);
  } else {
    rows = db.prepare("SELECT * FROM matches WHERE tournament_id = ? ORDER BY COALESCE(kickoff, '9999') ASC, created_at ASC LIMIT 40").all(t.id);
  }
  return {
    name: t.name,
    publicCode: t.public_code,
    status: t.status,
    hasTeam: Boolean(team),
    matches: rows.map(function (m) {
      return {
        id: m.id,
        stage: m.stage,
        group: m.group_name || null,
        round: m.round || null,
        kickoff: m.kickoff || '',
        status: m.status,
        teamA: teamMap.get(m.team_a_id) || 'TBD',
        teamB: teamMap.get(m.team_b_id) || 'TBD',
        scoreA: m.score_a,
        scoreB: m.score_b,
        penaltyA: m.penalty_a,
        penaltyB: m.penalty_b,
        venue: venueMap.get(m.venue_id) || ''
      };
    })
  };
}

function captainPortalView(app, season) {
  var squad = serializeSquad(app, season);
  var announcements = db.prepare("SELECT id, title, body, created_at FROM season_announcements WHERE season_id = ? AND published = 1 AND audience IN ('public','captains') ORDER BY created_at DESC LIMIT 20").all(season.id);
  return {
    season: {
      name: season.name,
      slug: season.slug,
      status: season.status,
      formatSummary: season.format_summary || '',
      seasonStartDate: season.season_start_date || '',
      scheduleNotes: season.schedule_notes || '',
      prize: { title: season.prize_title || '', amount: season.prize_amount || '', notes: season.prize_notes || '', confirmed: Boolean(season.prize_confirmed) },
      rulesText: season.rules_text || '',
      eligibilityText: season.eligibility_text || '',
      minPlayers: Number(season.min_players || 7),
      maxPlayers: Number(season.max_players || 9)
    },
    captain: {
      reference: app.reference,
      teamName: app.team_name,
      captainName: app.full_name,
      dateOfBirth: app.date_of_birth || '',
      school: app.school || '',
      nationality: app.nationality || '',
      residenceCity: app.residence_city || '',
      status: app.status,
      paymentStatus: app.payment_status,
      paymentNote: app.payment_note || ''
    },
    squad: squad,
    announcements: announcements,
    fixtures: captainFixtures(app, season)
  };
}

function validateSquadPlayers(players, season, captainName) {
  if (!Array.isArray(players)) throw httpError(400, 'Players list is required.');
  var min = Number(season.min_players || 7);
  var max = Number(season.max_players || 9);
  if (players.length < min || players.length > max) throw httpError(400, 'Squad must have between ' + min + ' and ' + max + ' players (including captain).');
  var cleaned = [];
  var seenJersey = new Set();
  var captainCount = 0;
  for (var i = 0; i < players.length; i++) {
    var p = players[i] || {};
    var fullName = clean(p.fullName, 80);
    var school = clean(p.school, 120);
    var location = validateLocation(p.nationality, p.residenceCity, fullName);
    var role = clean(p.role, 30);
    var position = clean(p.position, 30);
    var notes = clean(p.notes, 200);
    var jersey = p.jerseyNumber === '' || p.jerseyNumber === null || p.jerseyNumber === undefined ? null : Number(p.jerseyNumber);
    var isCaptain = Boolean(p.isCaptain);
    if (fullName.length < 2) throw httpError(400, 'Every player needs a full name.');
    var dob = validateDateOfBirth(p.dateOfBirth, season, fullName);
    if (jersey !== null) {
      if (!Number.isInteger(jersey) || jersey < 0 || jersey > 99) throw httpError(400, 'Jersey number must be 0-99 (' + fullName + ').');
      if (seenJersey.has(jersey)) throw httpError(400, 'Duplicate jersey number: ' + jersey + '.');
      seenJersey.add(jersey);
    }
    if (isCaptain) captainCount++;
    cleaned.push({ fullName: fullName, dateOfBirth: dob.dateOfBirth, school: school, nationality: location.nationality, residenceCity: location.residenceCity, role: role, position: position, jerseyNumber: jersey, isCaptain: isCaptain ? 1 : 0, notes: notes });
  }
  if (captainCount !== 1) throw httpError(400, 'Select exactly one captain in the squad list.');
  // ensure captain row exists; if captainName not present, allow but keep selected captain row.
  return cleaned;
}

function saveCaptainSquad(app, season, body) {
  var squad = getOrCreateSquad(app.id, season.id);
  if (squad.locked) throw httpError(409, 'Your squad is locked. Contact the organizer for changes.');
  var players = validateSquadPlayers(body.players || [], season, app.full_name);
  var now = nowISO();
  var del = db.prepare('DELETE FROM season_players WHERE squad_id = ?');
  var ins = db.prepare('INSERT INTO season_players (id, squad_id, full_name, date_of_birth, school, nationality, residence_city, grade, section, role, position, jersey_number, is_captain, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  transaction(function () {
    del.run(squad.id);
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      ins.run(uid('sp'), squad.id, p.fullName, p.dateOfBirth, p.school, p.nationality, p.residenceCity, '', '', p.role, p.position, p.jerseyNumber, p.isCaptain, p.notes, now);
    }
    db.prepare('UPDATE season_squads SET submitted_at = COALESCE(submitted_at, ?), updated_at = ? WHERE id = ?').run(now, now, squad.id);
  });
  logSeasonAudit(season.id, 'captain', 'Squad saved', app.reference + ' — ' + players.length + ' players');
  return serializeSquad(app, season);
}

function setSquadLock(applicationId, locked, actor) {
  var app = getApplicationById(applicationId);
  if (!app) throw httpError(404, 'Application not found.');
  getOrCreateSquad(app.id, app.season_id);
  db.prepare('UPDATE season_squads SET locked=?, updated_at=? WHERE application_id=?').run(locked ? 1 : 0, nowISO(), applicationId);
  logSeasonAudit(app.season_id, actor, locked ? 'Squad locked' : 'Squad unlocked', app.reference + ' — ' + app.team_name);
  return getApplicationById(applicationId);
}


function setPaymentStatus(applicationId, paymentStatus, note, actor) {
  var app = getApplicationById(applicationId);
  if (!app) throw httpError(404, 'Application not found.');
  var allowed = ['not_required','pending_confirmation','confirmed','waived','rejected'];
  if (allowed.indexOf(paymentStatus) === -1) throw httpError(400, 'Invalid payment status.');
  db.prepare('UPDATE season_applications SET payment_status=?, payment_note=?, updated_at=? WHERE id=?')
    .run(paymentStatus, clean(note, 300), nowISO(), applicationId);
  logSeasonAudit(app.season_id, actor, 'Payment status updated', app.reference + ' -> ' + paymentStatus);
  return getApplicationById(applicationId);
}

function listAnnouncements(seasonId, audience) {
  if (audience === 'captain') {
    return db.prepare("SELECT * FROM season_announcements WHERE season_id = ? AND published = 1 AND audience IN ('public','captains') ORDER BY created_at DESC").all(seasonId);
  }
  if (audience === 'admin') {
    return db.prepare('SELECT * FROM season_announcements WHERE season_id = ? ORDER BY created_at DESC').all(seasonId);
  }
  return db.prepare("SELECT * FROM season_announcements WHERE season_id = ? AND published = 1 AND audience = 'public' ORDER BY created_at DESC").all(seasonId);
}

function createAnnouncement(seasonId, body, actor) {
  var title = clean(body.title, 120);
  var msg = clean(body.body, 4000);
  var audience = ['public','captains','both'].indexOf(body.audience) !== -1 ? body.audience : 'public';
  if (audience === 'both') audience = 'captains'; // captains audience includes public in our view, but store as captains+public flag by creating two? simpler: captains means captains-only; public means public; both => store public and also create captains copy
  if (title.length < 2) throw httpError(400, 'Announcement title is required.');
  if (msg.length < 2) throw httpError(400, 'Announcement message is required.');
  var now = nowISO();
  if (body.audience === 'both') {
    db.prepare('INSERT INTO season_announcements (id, season_id, title, body, audience, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
      .run(uid('san'), seasonId, title, msg, 'public', now, now);
    db.prepare('INSERT INTO season_announcements (id, season_id, title, body, audience, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
      .run(uid('san'), seasonId, title, msg, 'captains', now, now);
  } else {
    db.prepare('INSERT INTO season_announcements (id, season_id, title, body, audience, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(uid('san'), seasonId, title, msg, audience, body.published === false ? 0 : 1, now, now);
  }
  logSeasonAudit(seasonId, actor, 'Announcement posted', title);
}

function deleteAnnouncement(seasonId, id, actor) {
  var row = db.prepare('SELECT * FROM season_announcements WHERE id = ? AND season_id = ?').get(id, seasonId);
  if (!row) throw httpError(404, 'Announcement not found.');
  db.prepare('DELETE FROM season_announcements WHERE id = ?').run(id);
  logSeasonAudit(seasonId, actor, 'Announcement deleted', row.title);
}

function updateApplicationFields(id, body, actor) {
  var app = getApplicationById(id);
  if (!app) throw httpError(404, 'Application not found.');
  var season = ensureSeason();
  var fullName = clean(body.fullName || app.full_name, 80);
  var dobRaw = body.dateOfBirth !== undefined ? body.dateOfBirth : app.date_of_birth;
  var dob = validateDateOfBirth(dobRaw, season, fullName);
  var school = clean(body.school !== undefined ? body.school : app.school, 120);
  var location = validateLocation(body.nationality !== undefined ? body.nationality : (app.nationality || 'Indian'), body.residenceCity !== undefined ? body.residenceCity : (app.residence_city || 'Jeddah'), fullName);
  var teamName = clean(body.teamName || app.team_name, 60);
  var phone = clean(body.phone || app.phone, 30);
  var email = clean(body.email !== undefined ? body.email : app.email, 120);
  var guardianName = clean(body.guardianName || app.guardian_name, 80);
  var guardianPhone = clean(body.guardianPhone || app.guardian_phone, 30);
  var note = clean(body.reviewNote !== undefined ? body.reviewNote : app.review_note, 500);
  if (fullName.length < 2 || teamName.length < 2) throw httpError(400, 'Name/team name is too short.');
  if (phone.replace(/[^0-9+]/g,'').length < 7) throw httpError(400, 'Enter a valid captain phone number.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Enter a valid email address.');
  if (guardianName.length < 2) throw httpError(400, 'Enter a parent/guardian name.');
  if (guardianPhone.replace(/[^0-9+]/g,'').length < 7) throw httpError(400, 'Enter a valid guardian phone number.');
  db.prepare('UPDATE season_applications SET full_name=?, date_of_birth=?, school=?, nationality=?, residence_city=?, team_name=?, phone=?, email=?, guardian_name=?, guardian_phone=?, review_note=?, updated_at=? WHERE id=?')
    .run(fullName, dob.dateOfBirth, school, location.nationality, location.residenceCity, teamName, phone, email, guardianName, guardianPhone, note, nowISO(), id);
  logSeasonAudit(app.season_id, actor, 'Application edited', app.reference);
  return getApplicationById(id);
}

function seasonAnalytics(seasonId) {
  var season = getSeasonById(seasonId);
  var counts = countByStatus(seasonId);
  var totalPlayers = db.prepare("SELECT COUNT(*) AS n FROM season_players p JOIN season_squads s ON s.id=p.squad_id WHERE s.season_id = ?").get(seasonId).n;
  var submittedSquads = db.prepare("SELECT COUNT(*) AS n FROM season_squads WHERE season_id = ? AND submitted_at IS NOT NULL").get(seasonId).n;
  var lockedSquads = db.prepare("SELECT COUNT(*) AS n FROM season_squads WHERE season_id = ? AND locked = 1").get(seasonId).n;
  var gradeRows = db.prepare("SELECT grade, COUNT(*) AS n FROM season_applications WHERE season_id = ? GROUP BY grade").all(seasonId);
  var paymentRows = db.prepare("SELECT payment_status, COUNT(*) AS n FROM season_applications WHERE season_id = ? GROUP BY payment_status").all(seasonId);
  var appRows = db.prepare("SELECT date_of_birth FROM season_applications WHERE season_id = ?").all(seasonId);
  var reference = ageReferenceDate(season);
  var ageBuckets = {};
  for (var i = 0; i < appRows.length; i++) {
    var dob = parseDateOnly(appRows[i].date_of_birth);
    var age = dob ? ageOnDate(dob, reference) : 'unknown';
    ageBuckets[age] = (ageBuckets[age] || 0) + 1;
  }
  var ageRows = Object.keys(ageBuckets).map(function (age) { return { age: age, n: ageBuckets[age] }; }).sort(function (a, b) { return Number(a.age) - Number(b.age); });
  return {
    applications: counts,
    approvedTeams: counts.approved,
    waitlisted: counts.waitlist,
    pending: counts.pending,
    totalPlayers: totalPlayers,
    submittedSquads: submittedSquads,
    lockedSquads: lockedSquads,
    byAge: ageRows,
    byGrade: gradeRows,
    payments: paymentRows,
    teamLimit: season.team_limit,
    spotsLeft: Math.max(0, Number(season.team_limit || 16) - counts.approved)
  };
}

function exportApplicationsCsv(seasonId) {
  var rows = db.prepare("SELECT reference, full_name, date_of_birth, school, nationality, residence_city, phone, email, guardian_name, guardian_phone, team_name, status, payment_status, review_note, created_at FROM season_applications WHERE season_id = ? ORDER BY created_at DESC").all(seasonId);
  var header = ['reference','full_name','date_of_birth','school','nationality','residence_city','phone','email','guardian_name','guardian_phone','team_name','status','payment_status','review_note','created_at'];
  function esc(v){
    v = String(v == null ? '' : v);
    // Neutralise spreadsheet formula injection before quoting.
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g,'""') + '"' : v;
  }
  var lines = [header.join(',')];
  for (var i=0;i<rows.length;i++){ var r=rows[i]; lines.push(header.map(function(k){ return esc(r[k]); }).join(',')); }
  return lines.join('\n');
}

module.exports = {
  SEASON_SLUG,
  ensureSeason,
  getSeasonBySlug,
  getSeasonById,
  publicSeasonView,
  hostSeasonView,
  submitApplication,
  requireSeasonAdmin,
  updateSeasonSettings,
  getApplicationById,
  setApplicationStatus,
  issueCaptainCode,
  revokeCaptainCode,
  captainLogin,
  requireCaptain,
  captainPortalView,
  saveCaptainSquad,
  setSquadLock,
  setPaymentStatus,
  listAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  updateApplicationFields,
  seasonAnalytics,
  exportApplicationsCsv
};
