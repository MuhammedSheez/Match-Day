'use strict';

/* Matchday Cup — Season 01 client views.
   Everything here is public-safe: no private captain data is exposed to the
   public season page, the admin page only renders for an authenticated host. */

const SEASON_SLUG = 'season-01';
const CAPTAIN_TOKEN_KEY = 'matchday.seasonCaptainToken';

function seasonHeader(s, extraActions) {
  return `<header class="site-header">
    <nav class="nav shell" aria-label="Primary">
      ${brandHTML()}
      <div class="nav-links">
        <a href="#/season/${SEASON_SLUG}">Season 01</a>
        <a href="#/season/${SEASON_SLUG}/apply">Apply</a>
        <a href="#/season/${SEASON_SLUG}/captain">Captain portal</a>
      </div>
      ${navMenuHTML([
        '<a href="#/">Home</a>',
        `<a href="#/season/${SEASON_SLUG}/apply">Apply as captain</a>`,
        `<a href="#/season/${SEASON_SLUG}/captain">Captain sign in</a>`
      ])}
      <div class="nav-actions">
        <a class="btn btn-ghost btn-sm" href="#/">Home</a>
        ${extraActions || ''}
      </div>
    </nav>
  </header>`;
}

function seasonStatusBadge(status) {
  const tone = status === 'open' || status === 'in_progress' ? 'live'
    : status === 'completed' ? 'approved'
    : status === 'cancelled' ? 'rejected'
    : 'group';
  return `<span class="badge ${tone}">${esc(String(status || 'draft').replace(/_/g, ' '))}</span>`;
}

async function renderSeason() {
  setTitle('Matchday Cup — Season 01');
  app.innerHTML = bootScreen('Loading Season 01…');
  try {
    const data = await api('/season');
    renderSeasonPage(data.season);
  } catch (err) {
    app.innerHTML = errorScreen('Season unavailable', err.message || 'Could not load Season 01.');
  }
}

function seasonApplyLabel(s) {
  if (s.canApply) return 'Apply as captain';
  return s.applicationsPhase === 'soon' ? 'Applications opening soon' : 'Applications closed';
}

function renderSeasonPage(s) {
  const spots = s.counts ? s.counts.spotsLeft : 0;
  const approved = s.counts ? s.counts.approved : 0;
  const regLine = (s.registrationWindowStart || s.registrationWindowEnd)
    ? `${esc(s.registrationWindowStart || 'TBA')} to ${esc(s.registrationWindowEnd || 'TBA')}`
    : 'To be announced';
  const announcements = (s.announcements && s.announcements.length)
    ? s.announcements.map((a) => `<div class="announcement">
        <div class="row spread gap-10"><strong>${esc(a.title)}</strong><span class="tiny muted">${esc(fmtDate(a.created_at))}</span></div>
        <p class="small muted" style="margin-top:6px;white-space:pre-wrap">${esc(a.body)}</p>
      </div>`).join('')
    : '<p class="small muted">No announcements yet.</p>';

  app.innerHTML = `
    ${seasonHeader(s, s.canApply ? `<a class="btn btn-primary btn-sm" href="#/season/${SEASON_SLUG}/apply">Apply as captain</a>` : '')}
    <main id="main">
      <section class="public-hero shell">
        <div class="row gap-8 wrap">
          ${s.published ? seasonStatusBadge(s.status) : '<span class="badge pending">Coming soon</span>'}
          ${s.published ? '<span class="badge approved">Published</span>' : ''}
          <span class="badge">Season 01</span>
        </div>
        <h1>${esc(s.name)}</h1>
        <p class="hero-slogan" style="margin-top:8px">Matchday — Where Every Game Matters.</p>
        <div class="meta">
          <span>${icon('users')} ${s.teamLimit} captain slots</span><span>&middot;</span>
          <span>${icon('calendar')} ${esc(s.seasonStartDate || 'Start date TBA')}</span><span>&middot;</span>
          <span>${icon('trophy')} ${esc(((s.prize && s.prize.amount) || 'SAR 300') + ((s.prize && s.prize.title) ? ' — ' + s.prize.title : ''))}</span>
        </div>
        <div class="row gap-8 wrap" style="margin-top:22px">
          ${s.canApply
            ? `<a class="btn btn-primary btn-sm" href="#/season/${SEASON_SLUG}/apply">Apply as captain</a>`
            : `<span class="btn btn-ghost btn-sm" aria-disabled="true">${esc(seasonApplyLabel(s))}</span>`}
          ${s.captainPortalEnabled
            ? `<a class="btn btn-ghost btn-sm" href="#/season/${SEASON_SLUG}/captain">${icon('key')} Captain portal</a>`
            : '<span class="btn btn-ghost btn-sm" aria-disabled="true">Captain portal opens soon</span>'}
        </div>
      </section>

      <div class="shell public-grid">
        <div>
          <section class="panel">
            <div class="panel-head"><div><h2>What this season is</h2><p>Official Matchday Cup Season 01 information.</p></div></div>
            <div class="stack" style="gap:10px">
              <div class="row spread gap-10"><span class="small muted">Eligibility</span><span class="small bold" style="text-align:right">Indian players in Jeddah, 16 or under</span></div>
              <div class="row spread gap-10"><span class="small muted">Format</span><span class="small bold">4 groups of 4, top 2 qualify</span></div>
              <div class="row spread gap-10"><span class="small muted">Knockout</span><span class="small bold">Quarter-finals → Semis → Final</span></div>
              <div class="row spread gap-10"><span class="small muted">Total matches</span><span class="small bold">31</span></div>
              <div class="row spread gap-10"><span class="small muted">Venue</span><span class="small bold" style="text-align:right">${esc(s.venue || 'To be announced')}</span></div>
              <div class="row spread gap-10"><span class="small muted">Tournament dates</span><span class="small bold" style="text-align:right">${esc(s.seasonStartDate || 'To be announced')}</span></div>
              <div class="row spread gap-10"><span class="small muted">Registration fee</span><span class="small bold" style="text-align:right">${esc(s.applicationFeeAmount || 'To be announced')}</span></div>
              <div class="row spread gap-10"><span class="small muted">Registration window</span><span class="small bold" style="text-align:right">${regLine}</span></div>
              <div class="row spread gap-10"><span class="small muted">Captain slots</span><span class="small bold">${approved} approved / ${s.teamLimit} (${spots} left)</span></div>
            </div>
            <p class="small muted" style="margin-top:14px;line-height:1.7">${esc(s.formatSummary || '')}</p>
          </section>

          <section class="panel" style="margin-top:18px">
            <div class="panel-head"><div><h2>Rules &amp; eligibility</h2><p>Read before applying.</p></div></div>
            <div class="notice-box" style="margin-bottom:12px"><strong>Eligibility:</strong> ${esc(s.eligibilityText || '')}</div>
            <p class="small muted" style="white-space:pre-wrap;line-height:1.75">${esc(s.rulesText || '')}</p>
          </section>

          <section class="panel" style="margin-top:18px">
            <div class="panel-head"><div><h2>Announcements</h2><p>Public updates from organizers.</p></div></div>
            ${announcements}
          </section>
        </div>

        <div>
          <section class="panel">
            <div class="panel-head"><div><h2>Prize</h2><p>Independently funded.</p></div></div>
            <div class="prize-card">
              <div class="kicker">${esc((s.prize && s.prize.title) || "Champions' Cash Prize")}</div>
              <div class="prize-amount">${esc((s.prize && s.prize.amount) || 'SAR 300')}</div>
              <p class="small muted" style="margin-top:8px;line-height:1.7">${esc((s.prize && s.prize.notes) || '')}</p>
              <p class="tiny muted-2" style="margin-top:10px">${s.prize && s.prize.confirmed ? 'Prize confirmed by organizers. No runner-up or individual awards.' : 'Prize shown as planned; organizer confirmation pending.'}</p>
            </div>
          </section>

          <section class="panel" style="margin-top:18px">
            <div class="panel-head"><div><h2>Captain application</h2><p>Apply first. No payment collected now.</p></div></div>
            <p class="small muted" style="line-height:1.7;margin-bottom:14px">Captains submit an application. Approved captains receive a private access code for squad submission and tournament updates.</p>
            ${s.canApply
              ? `<a class="btn btn-primary btn-block" href="#/season/${SEASON_SLUG}/apply">Apply as captain</a>`
              : `<div class="notice-box">${esc(seasonApplyLabel(s))}. Check back for the announcement.</div>`}
            <a class="btn btn-ghost btn-block" style="margin-top:8px" href="#/season/${SEASON_SLUG}/captain">I have a captain code</a>
          </section>

          ${s.tournament ? `<section class="panel" style="margin-top:18px">
            <div class="panel-head"><div><h2>Tournament</h2><p>Live fixtures and results.</p></div><span class="badge group">${esc(s.tournament.status)}</span></div>
            <div class="stack" style="gap:8px">
              ${infoRow('Tournament', s.tournament.name)}
              ${infoRow('Public code', s.tournament.publicCode)}
              ${infoRow('Teams', String(s.tournament.teamCount))}
              ${infoRow('Matches', String(s.tournament.matchCount))}
            </div>
            <a class="btn btn-ghost btn-block" style="margin-top:12px" href="#/t/${esc(s.tournament.publicCode)}">Open fixtures &amp; results</a>
          </section>` : ''}

          <section class="panel" style="margin-top:18px">
            <div class="panel-head"><div><h2>Schedule</h2><p>Published by admins.</p></div></div>
            <p class="small muted" style="white-space:pre-wrap;line-height:1.7">${esc(s.scheduleNotes || 'Schedule will be published after teams are confirmed.')}</p>
          </section>

          ${s.showAds ? `<section class="panel ad-slot" style="margin-top:18px">
            <span class="tiny muted-2">Sponsored</span>
            <p class="small muted" style="margin-top:6px">Contextual, privacy-friendly ads only. Disabled by default.</p>
          </section>` : ''}
        </div>
      </div>
    </main>
    ${footerHTML('Matchday Cup — Season 01')}`;
}

async function renderSeasonApply() {
  setTitle('Apply as Captain — Season 01');
  app.innerHTML = bootScreen('Loading application form…');
  let season;
  try {
    season = (await api('/season')).season;
  } catch (err) {
    app.innerHTML = errorScreen('Season unavailable', err.message || 'Could not load Season 01.');
    return;
  }
  if (!season.canApply) {
    app.innerHTML = errorScreen(seasonApplyLabel(season), season.applicationsPhase === 'soon' ? 'Captain applications are opening soon. Check back shortly.' : 'Captain applications are not open right now.');
    return;
  }
  app.innerHTML = `
    ${seasonHeader(season)}
    <main id="main" class="shell" style="padding:28px 0 60px;max-width:900px">
      <div class="row gap-8 wrap" style="margin-bottom:14px"><a class="link small" href="#/season/${SEASON_SLUG}">&larr; Season 01</a></div>
      <div class="section-head">
        <div><span class="kicker">Captain application</span><h1 style="margin-top:10px">Apply for Matchday Cup — Season 01</h1></div>
        <p>Open to Indian football players residing in Jeddah, 16 or under on the tournament date. Any school. No payment is collected now.</p>
      </div>
      <form class="panel form-stack" data-form="season-apply" style="margin-top:18px">
        <div class="notice-box"><strong>Before you apply:</strong> You are applying as a team captain. If approved, you will receive a private access code to submit your squad. ${esc(season.eligibilityText || '')}</div>
        <div class="form-grid">
          ${field('fullName', 'Captain full name', 'text', 'Your full name', true)}
          ${field('dateOfBirth', 'Date of birth', 'date', '', true)}
          ${field('school', 'School (optional)', 'text', 'School name')}
          ${field('nationality', 'Nationality', 'text', 'Indian', true, 'Indian')}
          ${field('residenceCity', 'City of residence', 'text', 'Jeddah', true, 'Jeddah')}
          ${field('phone', 'Captain phone / WhatsApp', 'tel', '+966…', true)}
          ${field('email', 'Email (optional)', 'email', 'you@example.com')}
          ${field('teamName', 'Team name', 'text', 'Your team name', true)}
          ${field('preferredRole', 'Preferred role (optional)', 'text', 'Captain / Player')}
        </div>
        <div class="form-grid" style="margin-top:10px">
          ${field('guardianName', 'Parent/guardian name', 'text', 'Full name', true)}
          ${field('guardianPhone', 'Parent/guardian phone', 'tel', '+966…', true)}
        </div>
        <div class="field" style="margin-top:10px"><label for="experience">Football experience (optional)</label><textarea id="experience" name="experience" rows="3" maxlength="500" placeholder="Teams played for, position, etc."></textarea></div>
        <div class="field"><label for="notes">Notes (optional)</label><textarea id="notes" name="notes" rows="2" maxlength="500" placeholder="Anything the organizer should know"></textarea></div>
        <label class="check-row"><input type="checkbox" name="eligibilityConfirmed" required> <span>I confirm I am an Indian football player residing in Jeddah, 16 or under on the tournament date, and the information is accurate.</span></label>
        <label class="check-row"><input type="checkbox" name="guardianConfirmed" required> <span>I confirm my parent/guardian is aware and consents to this registration. I understand Matchday stores date of birth, school, nationality, residence and contact details only for tournament administration and keeps them private.</span></label>
        <p class="tiny muted-2">Privacy: your date of birth, school and contact details are used for Season 01 eligibility and administration only. They are never shown publicly. No payment is collected on this form.</p>
        <div class="row gap-8 wrap" style="margin-top:8px">
          <button class="btn btn-primary" type="submit">Submit application</button>
          <a class="btn btn-ghost" href="#/season/${SEASON_SLUG}">Cancel</a>
        </div>
      </form>
    </main>
    ${footerHTML('Matchday Cup — Season 01')}`;
}

function selectField(name, label, options, required) {
  return `<div class="field"><label for="${name}">${esc(label)}</label><select id="${name}" name="${name}" ${required ? 'required' : ''}>${options.map((o) => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('')}</select></div>`;
}

async function renderSeasonCaptain() {
  setTitle('Captain Portal — Season 01');
  const token = localStorage.getItem(CAPTAIN_TOKEN_KEY) || '';
  if (!token) { renderSeasonCaptainLogin(); return; }
  app.innerHTML = bootScreen('Loading captain portal…');
  try {
    const data = await api('/season/captain/me', { headers: { 'x-captain-session': token } });
    renderCaptainPortal(data.portal, token);
  } catch (err) {
    localStorage.removeItem(CAPTAIN_TOKEN_KEY);
    renderSeasonCaptainLogin(err.message || 'Please sign in again.');
  }
}

function renderSeasonCaptainLogin(message) {
  setTitle('Captain Portal — Season 01');
  app.innerHTML = `<div class="auth-wrap"><div class="auth-card">
    ${brandHTML()}
    <span class="kicker">Season 01</span>
    <h1 style="margin-top:12px">Captain portal</h1>
    <p>Sign in with your application reference and the private access code sent by the organizer.</p>
    ${message ? `<div class="warning-box" style="margin-bottom:16px">${icon('alert')}<span>${esc(message)}</span></div>` : ''}
    <form data-form="season-captain-login">
      <div class="field"><label for="cap-ref">Application reference</label><input id="cap-ref" name="reference" required maxlength="30" placeholder="S01-XXXX-XXXX" autocomplete="off" autocapitalize="characters"></div>
      <div class="field"><label for="cap-code">Access code</label>
        <div class="code-input-row">
          <input id="cap-code" name="code" type="password" required maxlength="40" placeholder="CAP-XXXX-XXXX" autocomplete="off" autocapitalize="characters">
          <button class="btn btn-ghost btn-sm" type="button" data-action="season-toggle-code" aria-label="Show access code">${icon('lock')} <span>Show</span></button>
        </div>
      </div>
      <button class="btn btn-primary btn-block" type="submit">${icon('arrow')} Sign in</button>
    </form>
    <div class="fineprint">No code yet? <a class="link" href="#/season/${SEASON_SLUG}/apply">Apply as captain</a> or wait for organizer approval.<br><a class="link" href="#/season/${SEASON_SLUG}">Back to Season 01</a></div>
    ${authCreditHTML()}
  </div></div>`;
}

function captainSquadRow(p, i, locked) {
  p = p || {};
  const dis = locked ? 'disabled' : '';
  return `<div class="squad-editor-row" data-squad-row>
    <input name="p_name_${i}" placeholder="Full name" value="${esc(p.fullName || '')}" maxlength="80" required ${dis}>
    <input name="p_dob_${i}" type="date" value="${esc(p.dateOfBirth || '')}" required ${dis} aria-label="Date of birth">
    <input name="p_nationality_${i}" placeholder="Nationality" value="${esc(p.nationality || 'Indian')}" maxlength="60" required ${dis}>
    <input name="p_city_${i}" placeholder="City" value="${esc(p.residenceCity || 'Jeddah')}" maxlength="80" required ${dis}>
    <input name="p_school_${i}" placeholder="School" value="${esc(p.school || '')}" maxlength="120" ${dis}>
    <input name="p_pos_${i}" placeholder="Position" value="${esc(p.position || p.role || '')}" maxlength="30" ${dis}>
    <input name="p_jersey_${i}" placeholder="#" value="${p.jerseyNumber == null ? '' : esc(p.jerseyNumber)}" maxlength="2" inputmode="numeric" ${dis}>
    <input type="radio" name="p_captain" value="${i}" ${p.isCaptain ? 'checked' : ''} title="Captain" ${dis}>
    ${locked ? '<span></span>' : '<button type="button" class="btn-icon" data-action="season-remove-player" title="Remove">&times;</button>'}
  </div>`;
}

function captainSquadEditor(players, squad) {
  const rows = (players && players.length
    ? players
    : [{ fullName: '', dateOfBirth: '', nationality: 'Indian', residenceCity: 'Jeddah', school: '', position: '', jerseyNumber: '', isCaptain: true }])
    .map((p, i) => captainSquadRow(p, i, squad.locked)).join('');
  return `<form data-form="season-save-squad">
    <div class="squad-editor">
      <div class="squad-editor-head"><span>Player</span><span>Date of birth</span><span>Nationality</span><span>City</span><span>School</span><span>Position</span><span>#</span><span>Captain</span><span></span></div>
      <div id="season-squad-rows">${rows}</div>
    </div>
    <div class="row gap-8 wrap" style="margin-top:12px">
      ${squad.locked ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-action="season-add-player">+ Add player</button>'}
      ${squad.locked ? '' : '<button type="submit" class="btn btn-primary btn-sm">Save squad</button>'}
      <span class="tiny muted-2">Min ${squad.minPlayers}, max ${squad.maxPlayers}. All players must be 16 or under on the tournament date. No duplicate jersey numbers.</span>
    </div>
  </form>`;
}

function infoRow(label, value) {
  return `<div class="row spread gap-10"><span class="small muted">${esc(label)}</span><span class="small bold" style="text-align:right">${esc(value)}</span></div>`;
}

function captainFixturesHTML(fixtures) {
  if (!fixtures) return '<p class="small muted">Fixtures and results appear once the organizer links the Season 01 tournament.</p>';
  if (!fixtures.matches || !fixtures.matches.length) return '<p class="small muted">No fixtures published yet.</p>';
  const rows = fixtures.matches.map((m) => {
    const label = m.group ? m.group + ' · ' : '';
    const score = m.status === 'finished'
      ? `${m.scoreA == null ? 0 : m.scoreA}–${m.scoreB == null ? 0 : m.scoreB}`
      : 'vs';
    return `<div class="fixture-row">
      <div class="tiny muted">${esc(label)}${esc(m.kickoff ? fmtDateTime(m.kickoff) : 'TBD')}</div>
      <div class="row spread gap-8"><span class="small">${esc(m.teamA)}</span><span class="small bold">${esc(score)}</span><span class="small" style="text-align:right">${esc(m.teamB)}</span></div>
      ${m.venue ? `<div class="tiny muted-2">${esc(m.venue)}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="stack" style="gap:8px">${rows}</div>
    <a class="btn btn-ghost btn-sm" style="margin-top:10px" href="#/t/${esc(fixtures.publicCode)}">Open tournament page</a>`;
}

function renderCaptainPortal(portal, token) {
  const s = portal.season;
  const c = portal.captain;
  const squad = portal.squad;
  const players = squad.players || [];
  const announcements = (portal.announcements && portal.announcements.length)
    ? portal.announcements.map((a) => `<div class="announcement">
        <div class="row spread gap-10"><strong>${esc(a.title)}</strong><span class="tiny muted">${esc(fmtDate(a.created_at))}</span></div>
        <p class="small muted" style="margin-top:6px;white-space:pre-wrap">${esc(a.body)}</p>
      </div>`).join('')
    : '<p class="small muted">No announcements yet.</p>';

  app.innerHTML = `${seasonHeader(s)}
    <main id="main" class="shell" style="padding:28px 0 60px">
      <div class="row gap-8 wrap" style="margin-bottom:14px"><a class="link small" href="#/season/${SEASON_SLUG}">&larr; Season 01</a></div>
      <div class="public-hero" style="padding:0 0 10px">
        <div class="row gap-8 wrap"><span class="badge approved">Approved captain</span><span class="badge">${esc(c.reference)}</span></div>
        <h1 style="margin-top:10px">${esc(c.teamName)}</h1>
        <p class="small muted">Captain: ${esc(c.captainName)} &middot; 16 or under &middot; ${esc(c.school || 'School not provided')}</p>
      </div>
      <section class="panel" style="margin-bottom:18px">
        <div class="panel-head"><div><h2>Overview</h2><p>Your Season 01 status at a glance.</p></div></div>
        <div class="stat-grid">
          ${statTile('Application', c.status)}
          ${statTile('Payment', (c.paymentStatus || 'not_required').replace(/_/g, ' '))}
          ${statTile('Squad', `${players.length} / ${squad.maxPlayers}${squad.locked ? ' · locked' : ''}`)}
          ${statTile('Season', s.status)}
        </div>
        ${c.paymentNote ? `<p class="small muted" style="margin-top:10px">Payment note: ${esc(c.paymentNote)}</p>` : ''}
      </section>
      <div class="public-grid">
        <div>
          <section class="panel">
            <div class="panel-head">
              <div><h2>My squad</h2><p>${players.length} / ${squad.maxPlayers} players. ${squad.locked ? 'Locked by organizer.' : 'You can edit until locked.'}</p></div>
              ${squad.locked ? '<span class="badge pending">Locked</span>' : '<span class="badge approved">Editable</span>'}
            </div>
            <div id="squad-editor-wrap">${captainSquadEditor(players, squad)}</div>
          </section>
          <section class="panel" style="margin-top:18px">
            <div class="panel-head"><div><h2>Fixtures &amp; results</h2><p>Published by organizers.</p></div></div>
            ${captainFixturesHTML(portal.fixtures)}
          </section>
        </div>
        <div>
          <section class="panel">
            <div class="panel-head"><div><h2>Tournament information</h2><p>Season 01 details.</p></div></div>
            <div class="stack" style="gap:10px">
              ${infoRow('Format', s.formatSummary)}
              ${infoRow('Season start', s.seasonStartDate || 'TBA')}
              ${infoRow('Squad size', `${squad.minPlayers}–${squad.maxPlayers} players (including captain)`)}
              ${infoRow('Prize', `${(s.prize && s.prize.amount) || 'TBA'}${s.prize && s.prize.confirmed ? ' (confirmed)' : ' (planned)'}`)}
            </div>
            <p class="small muted" style="margin-top:12px;white-space:pre-wrap;line-height:1.7">${esc(s.scheduleNotes || '')}</p>
          </section>
          <section class="panel" style="margin-top:18px">
            <div class="panel-head"><div><h2>Announcements</h2><p>For captains and public.</p></div></div>
            ${announcements}
          </section>
          <section class="panel" style="margin-top:18px">
            <div class="panel-head"><div><h2>Rules &amp; eligibility</h2></div></div>
            <p class="small muted" style="white-space:pre-wrap;line-height:1.7">${esc(s.rulesText || '')}</p>
          </section>
        </div>
      </div>
    </main>
    ${footerHTML('Matchday Cup — Season 01')}`;
}

/* ---------- Host (admin) Season 01 tab ---------- */

function hostSeasonStatusBadge(status) {
  return seasonStatusBadge(status);
}

function renderSeasonHostLogin(message = '') {
  setTitle('Season 01 Host Portal');
  app.innerHTML = `<div class="auth-wrap">
    <div class="auth-card season-host-login">
      ${brandHTML()}
      <span class="kicker">Season 01 Host Portal</span>
      <h1 style="margin-top:12px">Manage Matchday Cup — Season 01</h1>
      <p>This is the private Season 01 control board. Review applications, issue captain codes, manage squads and publish updates.</p>
      ${message ? `<div class="warning-box" style="margin-bottom:16px">${icon('alert')}<span>${esc(message)}</span></div>` : ''}
      <form data-form="season-host-lookup">
        <div class="field">
          <label for="season-host-code">Season 01 host code</label>
          <input id="season-host-code" name="code" type="password" required maxlength="40" placeholder="Enter your private host code" autocomplete="off" autocapitalize="characters" autofocus>
        </div>
        <button class="btn btn-primary btn-block" type="submit">${icon('arrow')} Open Season 01 board</button>
      </form>
      <div class="fineprint"><a class="link" href="#/season/season-01">Back to Season 01</a><br>${authCreditHTML()}</div>
    </div>
  </div>`;
}

async function renderSeasonHost(slug = SEASON_SLUG) {
  if (slug !== SEASON_SLUG) {
    renderSeason(slug);
    return;
  }
  setTitle('Season 01 Host Portal');
  const code = state.seasonHostCode || localStorage.getItem(LS.seasonHost) || '';
  if (!code) {
    renderSeasonHostLogin();
    return;
  }
  app.innerHTML = `<div class="season-host-page">
    <header class="season-host-bar">
      ${brandHTML()}
      <div class="row gap-8 wrap">
        <span class="badge approved">Season 01 Host Portal</span>
        <button type="button" class="btn btn-ghost btn-sm" data-action="season-host-logout">${icon('logout')} Sign out</button>
      </div>
    </header>
    <main class="season-host-main">
      <div class="season-host-intro">
        <div><span class="kicker">Private control board</span><h1>Matchday Cup — Season 01</h1><p>Everything for applications, captains, squads, announcements and tournament readiness.</p></div>
        <a class="btn btn-ghost btn-sm" href="#/season/season-01">${icon('external')} Public Season 01 page</a>
      </div>
      <div id="season-host-admin-wrap">${bootScreen('Loading Season 01 board…')}</div>
    </main>
  </div>`;
  await renderSeasonHostAdmin();
}

async function renderSeasonHostAdmin() {
  const code = state.seasonHostCode || localStorage.getItem(LS.seasonHost) || '';
  const wrap = document.getElementById('season-host-admin-wrap');
  if (!code || !wrap) return;
  try {
    const data = await api('/season/admin', { headers: { 'x-season-host-code': code } });
    wrap.innerHTML = hostSeasonAdminHTML(data.season);
  } catch (err) {
    state.seasonHostCode = '';
    localStorage.removeItem(LS.seasonHost);
    renderSeasonHostLogin('That Season 01 host code is not valid. Enter it again.');
  }
}

async function refreshSeasonAdminUI() {
  if (document.getElementById('season-host-admin-wrap')) return renderSeasonHostAdmin();
  return renderHostSeasonAdmin();
}

async function renderHostSeasonAdmin() {
  const hostCode = state.hostCode || localStorage.getItem(LS.host) || '';
  if (!hostCode) {
    toast('Open a host dashboard first.', 'error');
    return;
  }
  const wrap = document.getElementById('host-season-wrap');
  if (!wrap) return;
  wrap.innerHTML = bootScreen('Loading Season 01 admin…', true);
  try {
    const data = await api('/season/admin', { headers: { 'x-host-code': hostCode } });
    wrap.innerHTML = hostSeasonAdminHTML(data.season);
  } catch (err) {
    wrap.innerHTML = errorScreen('Season admin unavailable', err.message || 'Could not load Season 01 admin.');
  }
}

function statTile(label, value) {
  return `<div class="stat-tile"><div class="tiny muted">${esc(label)}</div><div class="stat-value">${esc(value)}</div></div>`;
}

function hostSeasonAdminHTML(season) {
  const s = season;
  const settings = s.settings || {};
  const apps = s.applications || [];
  const analytics = s.analytics || {};
  const statusOptions = ['draft', 'open', 'locked', 'in_progress', 'completed', 'cancelled'];
  return `
    <div class="panel-head" style="margin-bottom:14px">
      <div><h2>Season 01 admin</h2><p>Applications, squads, prizes and announcements for Matchday Cup.</p></div>
      <button class="btn btn-ghost btn-sm" type="button" data-action="season-admin-refresh">${icon('refresh')} Refresh</button>
    </div>

    <div class="stack" style="gap:16px">
      <section class="panel">
        <div class="panel-head"><div><h3>Season controls</h3><p>Publish the portal, open applications, enable the captain portal.</p></div>${hostSeasonStatusBadge(settings.status)}</div>
        <form class="form-stack" data-form="season-admin-settings">
          <div class="form-grid">
            <div class="field"><label for="s-status">Season status</label>
              <select id="s-status" name="status">${statusOptions.map((v) => `<option value="${v}"${settings.status === v ? ' selected' : ''}>${v.replace('_', ' ')}</option>`).join('')}</select>
            </div>
            <div class="field"><label for="s-teamLimit">Team limit</label><input id="s-teamLimit" name="teamLimit" type="number" min="2" max="64" value="${settings.teamLimit || 16}"></div>
            <div class="field"><label for="s-minPlayers">Min players</label><input id="s-minPlayers" name="minPlayers" type="number" min="1" max="30" value="${settings.minPlayers || 7}"></div>
            <div class="field"><label for="s-maxPlayers">Max players</label><input id="s-maxPlayers" name="maxPlayers" type="number" value="9" readonly aria-describedby="s-maxPlayers-note"><span id="s-maxPlayers-note" class="tiny muted-2">Season 01 maximum is fixed at 9 players.</span></div>
          </div>
          <div class="row gap-16 wrap" style="margin-top:6px">
            ${checkboxRow('published', 'Season published', settings.published)}
            ${checkboxRow('applicationsOpen', 'Applications open', settings.applicationsOpen)}
            ${checkboxRow('captainPortalEnabled', 'Captain portal enabled', settings.captainPortalEnabled)}
            ${checkboxRow('paymentsEnabled', 'Payment tracking enabled', settings.paymentsEnabled)}
            ${checkboxRow('showSponsors', 'Show sponsors', settings.showSponsors)}
            ${checkboxRow('showAds', 'Show contextual ads', settings.showAds)}
            ${checkboxRow('prizeConfirmed', 'Prize confirmed', settings.prizeConfirmed)}
          </div>
          <div class="form-grid" style="margin-top:6px">
            ${field('registrationWindowStart', 'Registration opens', 'text', 'e.g. 10 Jan 2026', false, settings.registrationWindowStart)}
            ${field('registrationWindowEnd', 'Registration closes', 'text', 'e.g. 20 Jan 2026', false, settings.registrationWindowEnd)}
            ${field('seasonStartDate', 'Season start', 'text', 'e.g. 1 Feb 2026', false, settings.seasonStartDate)}
            ${field('venue', 'Venue', 'text', 'Leave blank for To be announced', false, settings.venue)}
            ${field('applicationFeeAmount', 'Application fee note (no payment collected)', 'text', 'Leave blank if none', false, settings.applicationFeeAmount)}
            ${field('linkedPublicCode', 'Linked tournament public code', 'text', 'e.g. CUP-XXXX', false, settings.linkedPublicCode)}
            ${field('prizeAmount', 'Prize amount', 'text', 'SAR 300', false, settings.prizeAmount)}
            ${field('prizeTitle', 'Prize title', 'text', "Champions' Cash Prize", false, settings.prizeTitle)}
          </div>
          <div class="field"><label for="s-prizeNotes">Prize notes</label><textarea id="s-prizeNotes" name="prizeNotes" rows="2">${esc(settings.prizeNotes || '')}</textarea></div>
          <div class="panel" style="margin:6px 0 0;padding:14px 16px;border:1px solid var(--line);background:var(--surface-2)">
            <div class="row spread gap-10 wrap" style="margin-bottom:10px">
              <div><h4 style="margin:0">Homepage invitation</h4><p class="small muted" style="margin:4px 0 0">Controls the cinematic Season 01 takeover section on the main Matchday homepage. It always reflects the live season status.</p></div>
            </div>
            ${checkboxRow('invitationEnabled', 'Show the Season 01 invitation on the homepage', settings.invitation && settings.invitation.enabled)}
            <div class="form-grid" style="margin-top:10px">
              ${field('invitationHeadline', 'Invitation headline', 'text', 'The inaugural Matchday Cup', false, settings.invitation && settings.invitation.headline)}
              ${field('invitationTagline', 'Invitation tagline', 'text', '16 planned teams. 7-a-side football. One champion.', false, settings.invitation && settings.invitation.tagline)}
            </div>
            <div class="field" style="margin-top:10px"><label for="s-invitationNote">Provisional note</label><input id="s-invitationNote" name="invitationNote" maxlength="240" value="${esc((settings.invitation && settings.invitation.note) || '')}" placeholder="Venue, dates, registration fees and physical prizes: to be announced."></div>
          </div>
          <div class="field"><label for="s-formatSummary">Format summary</label><textarea id="s-formatSummary" name="formatSummary" rows="2">${esc(settings.formatSummary || '')}</textarea></div>
          <div class="field"><label for="s-rulesText">Rules</label><textarea id="s-rulesText" name="rulesText" rows="4">${esc(settings.rulesText || '')}</textarea></div>
          <div class="field"><label for="s-eligibilityText">Eligibility</label><textarea id="s-eligibilityText" name="eligibilityText" rows="3">${esc(settings.eligibilityText || '')}</textarea></div>
          <div class="field"><label for="s-scheduleNotes">Schedule notes</label><textarea id="s-scheduleNotes" name="scheduleNotes" rows="2">${esc(settings.scheduleNotes || '')}</textarea></div>
          <div class="row gap-8 wrap"><button class="btn btn-primary" type="submit">Save season settings</button></div>
        </form>
      </section>

      <section class="panel">
        <div class="panel-head"><div><h3>Analytics</h3><p>Aggregate counts only — no individual player data.</p></div></div>
        <div class="stat-grid">
          ${statTile('Approved teams', (analytics.approvedTeams || 0) + ' / ' + (analytics.teamLimit || settings.teamLimit || 16))}
          ${statTile('Pending', analytics.pending || 0)}
          ${statTile('Waitlisted', analytics.waitlisted || 0)}
          ${statTile('Players', analytics.totalPlayers || 0)}
          ${statTile('Squads submitted', analytics.submittedSquads || 0)}
          ${statTile('Squads locked', analytics.lockedSquads || 0)}
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><div><h3>Applications (${apps.length})</h3><p>Review, approve, waitlist or correct captain applications.</p></div>
          <div class="row gap-8">
            <a class="btn btn-ghost btn-sm" href="/api/season/admin/export" data-export>${icon('download')} Export CSV</a>
          </div>
        </div>
        ${apps.length ? `<div class="admin-app-list">${apps.map((a) => hostSeasonApplicationCard(a)).join('')}</div>` : '<p class="small muted">No applications yet.</p>'}
      </section>

      <section class="panel">
        <div class="panel-head"><div><h3>Announcements</h3><p>Public or captain-only updates.</p></div></div>
        <form class="form-stack" data-form="season-admin-announce">
          <div class="field"><label for="a-title">Title</label><input id="a-title" name="title" maxlength="120" required></div>
          <div class="field"><label for="a-body">Message</label><textarea id="a-body" name="body" rows="3" maxlength="4000" required></textarea></div>
          <div class="field"><label for="a-audience">Audience</label><select id="a-audience" name="audience"><option value="public">Public</option><option value="captains">Captains only</option><option value="both">Both</option></select></div>
          <div class="row gap-8"><button class="btn btn-primary btn-sm" type="submit">Post announcement</button></div>
        </form>
      </section>
    </div>`;
}

function checkboxRow(name, label, checked) {
  return `<label class="check-row" style="margin:0"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}> <span>${esc(label)}</span></label>`;
}

function hostSeasonApplicationCard(a) {
  const canCode = a.status === 'approved';
  return `<article class="admin-app-card" data-app-id="${esc(a.id)}">
    <div class="row spread gap-10 wrap">
      <div>
        <div class="row gap-8 wrap"><strong>${esc(a.teamName)}</strong><span class="badge ${a.status === 'approved' ? 'approved' : a.status === 'pending' ? 'pending' : 'group'}">${esc(a.status)}</span></div>
        <p class="small muted">${esc(a.fullName)}${a.age !== null && a.age !== undefined ? ` &middot; ${esc(a.age)} years old` : ''}${a.dateOfBirth ? ` &middot; DOB ${esc(a.dateOfBirth)}` : ''}${a.school ? ' &middot; ' + esc(a.school) : ''} &middot; ${esc(a.reference)}</p>
      </div>
      <div class="row gap-6 wrap">
        ${a.status !== 'approved' ? `<button class="btn btn-primary btn-sm" type="button" data-action="season-app-approve" data-id="${esc(a.id)}">Approve</button>` : ''}
        ${a.status !== 'waitlist' ? `<button class="btn btn-ghost btn-sm" type="button" data-action="season-app-waitlist" data-id="${esc(a.id)}">Waitlist</button>` : ''}
        ${a.status !== 'needs_correction' ? `<button class="btn btn-ghost btn-sm" type="button" data-action="season-app-correct" data-id="${esc(a.id)}">Needs correction</button>` : ''}
        ${a.status !== 'rejected' ? `<button class="btn btn-ghost btn-sm" type="button" data-action="season-app-reject" data-id="${esc(a.id)}">Reject</button>` : ''}
      </div>
    </div>
    <div class="row gap-10 wrap small muted" style="margin-top:8px">
      <span>${icon('phone')} ${esc(a.phone)}</span>
      ${a.email ? `<span>${icon('mail')} ${esc(a.email)}</span>` : ''}
      <span>Guardian: ${esc(a.guardianName || '—')} ${esc(a.guardianPhone || '')}</span>
      <span>Payment: ${esc(a.paymentStatus)}</span>
      <span>Squad: ${a.playerCount} players${a.squadLocked ? ' (locked)' : ''}</span>
    </div>
    <div class="row gap-6 wrap" style="margin-top:10px">
      ${canCode ? `<button class="btn btn-primary btn-sm" type="button" data-action="season-app-issue-code" data-id="${esc(a.id)}">Issue captain code</button>` : ''}
      ${a.captainCodeIssued ? `<button class="btn btn-ghost btn-sm" type="button" data-action="season-app-revoke-code" data-id="${esc(a.id)}">Revoke code</button>` : ''}
      ${a.status === 'approved' ? `<button class="btn btn-ghost btn-sm" type="button" data-action="season-squad-lock" data-id="${esc(a.id)}" data-locked="${a.squadLocked ? '1' : '0'}">${a.squadLocked ? 'Unlock squad' : 'Lock squad'}</button>` : ''}
      <select class="input-inline" data-payment-for="${esc(a.id)}">
        ${['not_required', 'pending_confirmation', 'confirmed', 'waived', 'rejected'].map((v) => `<option value="${v}"${a.paymentStatus === v ? ' selected' : ''}>${v.replace(/_/g, ' ')}</option>`).join('')}
      </select>
      <button class="btn btn-ghost btn-sm" type="button" data-action="season-app-payment" data-id="${esc(a.id)}">Update payment</button>
    </div>
  </article>`;
}

function field(name, label, type, placeholder, required, value) {
  return `<div class="field"><label for="${name}">${esc(label)}</label><input id="${name}" name="${name}" type="${type || 'text'}" maxlength="160" placeholder="${esc(placeholder || '')}" value="${esc(value == null ? '' : value)}" ${required ? 'required' : ''}></div>`;
}
