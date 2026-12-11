'use strict';

const crypto = require('node:crypto');
const { db, transaction } = require('./db');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GROUP_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const STAGE_LABELS = {
  group: 'Group stage',
  r32: 'Round of 32',
  r16: 'Round of 16',
  qf: 'Quarter-final',
  sf: 'Semi-final',
  final: 'Final'
};

function uid(prefix) {
  return `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
}

function nowISO() {
  return new Date().toISOString();
}

function logActivity(tournamentId, action, detail = '') {
  try {
    db.prepare(`
      INSERT INTO activity_log (id, tournament_id, action, detail, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(uid('log'), tournamentId, String(action).slice(0, 80), String(detail || '').slice(0, 300), nowISO());
  } catch (err) {
    console.error('[activity] Could not record an activity entry.', err);
  }
}

function getActivity(tournamentId, limit = 20) {
  return db.prepare(`
    SELECT * FROM activity_log WHERE tournament_id = ?
    ORDER BY created_at DESC LIMIT ?
  `).all(tournamentId, Math.max(1, Math.min(100, Number(limit) || 20)));
}

function randomToken(length = 4) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return out;
}

function slugToken(name, length = 5) {
  const cleaned = String(name || '')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (!cleaned) return 'TEAM';
  return cleaned.slice(0, length);
}

function uniqueTeamCode(name) {
  const base = slugToken(name, 5);
  // Six random characters make team codes impractical to guess by hand.
  for (let i = 0; i < 60; i += 1) {
    const code = `${base}-${randomToken(6)}`;
    if (!db.prepare('SELECT 1 FROM teams WHERE code = ?').get(code)) return code;
  }
  return `TEAM-${randomToken(8)}`;
}

function uniqueTournamentCode(prefix) {
  // Six random characters from a 32-symbol alphabet gives ~1 billion values,
  // while legacy four-character codes continue to work.
  for (let i = 0; i < 80; i += 1) {
    const code = `${prefix}-${randomToken(6)}`;
    const hostClash = db.prepare('SELECT 1 FROM tournaments WHERE host_code = ?').get(code);
    const publicClash = db.prepare('SELECT 1 FROM tournaments WHERE public_code = ?').get(code);
    if (!hostClash && !publicClash) return code;
  }
  return `${prefix}-${randomToken(8)}`;
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function getTournamentByHostCode(code) {
  return db.prepare('SELECT * FROM tournaments WHERE host_code = ?').get(String(code || '').trim().toUpperCase());
}

function getTournamentByPublicCode(code) {
  return db.prepare('SELECT * FROM tournaments WHERE public_code = ?').get(String(code || '').trim().toUpperCase());
}

function getTeamByCode(code) {
  return db.prepare('SELECT * FROM teams WHERE code = ?').get(String(code || '').trim().toUpperCase());
}

function getTournamentById(id) {
  return db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
}

function getPlayers(teamId) {
  return db.prepare('SELECT * FROM players WHERE team_id = ? ORDER BY number IS NULL, number, created_at').all(teamId);
}

function getTeams(tournamentId) {
  const teams = db.prepare('SELECT * FROM teams WHERE tournament_id = ? ORDER BY created_at, name').all(tournamentId);
  for (const team of teams) team.players = getPlayers(team.id);
  return teams;
}

function getVenues(tournamentId) {
  return db.prepare('SELECT * FROM venues WHERE tournament_id = ? ORDER BY created_at, name').all(tournamentId);
}

function getMatches(tournamentId) {
  return db.prepare(`
    SELECT * FROM matches
    WHERE tournament_id = ?
    ORDER BY
      CASE WHEN stage = 'group' THEN 0 ELSE 1 END,
      group_name,
      COALESCE(round, 0),
      COALESCE(bracket_round, 0),
      COALESCE(bracket_slot, 0),
      created_at
  `).all(tournamentId);
}

function parseDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw httpError(400, 'That date and time is not valid.');
  return d.toISOString();
}

function stageLabel(stage) {
  return STAGE_LABELS[stage] || stage;
}

function matchMinutes(tournament) {
  const value = Number(tournament && tournament.match_minutes);
  return Number.isInteger(value) && value >= 1 ? value : 90;
}

function restMinutes(tournament) {
  const value = Number(tournament && tournament.rest_minutes);
  return Number.isInteger(value) && value >= 0 ? value : 30;
}

function matchWindow(match, tournament) {
  if (!match || !match.kickoff) return null;
  const start = new Date(match.kickoff).getTime();
  if (Number.isNaN(start)) return null;
  return { start, end: start + matchMinutes(tournament) * 60000 };
}

function windowsOverlap(a, b) {
  return a.start < b.end && b.start < a.end;
}

function restConflict(a, b, restMs) {
  return a.start < b.end + restMs && b.start < a.end + restMs;
}

/**
 * Reject a kickoff that double-books a venue or leaves a team with less than
 * the tournament's minimum rest. `excludeId` lets an existing match move.
 */
function assertScheduleConflict(tournament, candidate, excludeId = null) {
  if (!candidate.kickoff) return;
  const start = new Date(candidate.kickoff).getTime();
  if (Number.isNaN(start)) return;
  const window = { start, end: start + matchMinutes(tournament) * 60000 };
  const restMs = restMinutes(tournament) * 60000;
  const teams = new Set([candidate.teamAId, candidate.teamBId].filter(Boolean));
  const existing = db.prepare(`
    SELECT * FROM matches WHERE tournament_id = ? AND kickoff IS NOT NULL AND status != 'bye'
  `).all(tournament.id);

  for (const match of existing) {
    if (excludeId && match.id === excludeId) continue;
    const other = matchWindow(match, tournament);
    if (!other) continue;

    if (candidate.venueId && match.venue_id === candidate.venueId && windowsOverlap(window, other)) {
      throw httpError(409, 'That venue is already booked for another match at that time. Choose a later kickoff or a different venue.');
    }

    const shared = [match.team_a_id, match.team_b_id].find((id) => id && teams.has(id));
    if (shared && restConflict(window, other, restMs)) {
      const team = db.prepare('SELECT name FROM teams WHERE id = ?').get(shared);
      throw httpError(409, `${team ? team.name : 'That team'} needs at least ${restMinutes(tournament)} minutes between matches.`);
    }
  }
}

function requireAcknowledgement(condition, message) {
  if (condition) throw httpError(409, message);
}

function roundStage(totalRounds, round) {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return 'final';
  if (fromEnd === 1) return 'sf';
  if (fromEnd === 2) return 'qf';
  if (fromEnd === 3) return 'r16';
  if (fromEnd === 4) return 'r32';
  return `round${round}`;
}

function seedOrder(size) {
  let seeds = [1, 2];
  while (seeds.length < size) {
    const sum = seeds.length * 2 + 1;
    const next = [];
    for (const seed of seeds) next.push(seed, sum - seed);
    seeds = next;
  }
  return seeds;
}

function isPowerOfTwo(n) {
  return n > 0 && (n & (n - 1)) === 0;
}

function matchWinner(match) {
  if (!match) return null;
  if (match.status === 'bye') return match.team_a_id || match.team_b_id || null;
  if (match.status !== 'finished') return null;
  const a = match.score_a;
  const b = match.score_b;
  if (a === null || a === undefined || b === null || b === undefined) return null;
  if (a > b) return match.team_a_id || null;
  if (b > a) return match.team_b_id || null;
  const pa = match.penalty_a;
  const pb = match.penalty_b;
  if (pa !== null && pa !== undefined && pb !== null && pb !== undefined && pa !== pb) {
    return pa > pb ? match.team_a_id || null : match.team_b_id || null;
  }
  return null;
}

function syncTournamentCompletion(tournamentId) {
  const final = db.prepare(`
    SELECT * FROM matches WHERE tournament_id = ? AND stage = 'final'
    ORDER BY bracket_round DESC, bracket_slot DESC LIMIT 1
  `).get(tournamentId);
  const completed = Boolean(final && matchWinner(final));
  let status = 'completed';
  if (!completed) {
    const knockout = db.prepare("SELECT 1 FROM matches WHERE tournament_id = ? AND stage != 'group' LIMIT 1").get(tournamentId);
    const group = db.prepare("SELECT 1 FROM matches WHERE tournament_id = ? AND stage = 'group' LIMIT 1").get(tournamentId);
    status = knockout ? 'knockout' : (group ? 'group_stage' : 'registration');
  }
  db.prepare('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ? AND status != ?')
    .run(status, nowISO(), tournamentId, status);
}

function computeStandings(groupTeams, groupMatches, points, tiebreakOrder) {
  const table = new Map();
  for (const team of groupTeams) {
    table.set(team.id, {
      teamId: team.id,
      name: team.name,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDiff: 0,
      points: 0
    });
  }

  for (const match of groupMatches) {
    if (match.stage !== 'group' || match.status !== 'finished') continue;
    if (match.score_a === null || match.score_b === null) continue;
    const home = table.get(match.team_a_id);
    const away = table.get(match.team_b_id);
    if (!home || !away) continue;

    home.played += 1;
    away.played += 1;
    home.goalsFor += match.score_a;
    home.goalsAgainst += match.score_b;
    away.goalsFor += match.score_b;
    away.goalsAgainst += match.score_a;

    if (match.score_a > match.score_b) {
      home.won += 1;
      home.points += points.win;
      away.lost += 1;
      away.points += points.loss;
    } else if (match.score_a < match.score_b) {
      away.won += 1;
      away.points += points.win;
      home.lost += 1;
      home.points += points.loss;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += points.draw;
      away.points += points.draw;
    }
  }

  const rows = Array.from(table.values());
  for (const row of rows) row.goalDiff = row.goalsFor - row.goalsAgainst;
  const keys = String(tiebreakOrder || 'goal_diff,goals_for,name')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean);
  rows.sort((x, y) => {
    if (y.points - x.points) return y.points - x.points;
    for (const key of keys) {
      if (key === 'wins' && y.won - x.won) return y.won - x.won;
      if (key === 'goal_diff' && y.goalDiff - x.goalDiff) return y.goalDiff - x.goalDiff;
      if (key === 'goals_for' && y.goalsFor - x.goalsFor) return y.goalsFor - x.goalsFor;
    }
    return x.name.localeCompare(y.name);
  });
  rows.forEach((row, index) => { row.position = index + 1; });
  return rows;
}

function buildGroups(tournament, teams, matches, teamOpts = {}) {
  const points = {
    win: tournament.points_win,
    draw: tournament.points_draw,
    loss: tournament.points_loss
  };
  const groups = [];
  const count = Math.max(0, Math.min(8, tournament.group_count || 0));
  for (let i = 0; i < count; i += 1) {
    const name = GROUP_LETTERS[i];
    const groupTeams = teams.filter((team) => team.group_name === name);
    const groupMatches = matches.filter((match) => match.stage === 'group' && match.group_name === name);
    groups.push({
      name,
      teams: groupTeams.map((team) => serializeTeam(team, teamOpts)),
      standings: computeStandings(groupTeams, groupMatches, points, tournament.tiebreak_order)
    });
  }
  return groups;
}

function buildBracket(matches, teamMap) {
  const knockout = matches.filter((match) => match.stage !== 'group');
  if (!knockout.length) return null;
  const maxRound = Math.max(...knockout.map((match) => match.bracket_round || 1));
  const rounds = [];
  for (let round = 1; round <= maxRound; round += 1) {
    const roundMatches = knockout
      .filter((match) => (match.bracket_round || 1) === round)
      .sort((a, b) => (a.bracket_slot || 0) - (b.bracket_slot || 0));
    if (!roundMatches.length) continue;
    const stage = roundStage(maxRound, round);
    rounds.push({
      round,
      stage,
      label: stageLabel(stage),
      matches: roundMatches.map((match) => serializeMatch(match, teamMap))
    });
  }
  const final = rounds[rounds.length - 1]?.matches[0];
  return {
    rounds,
    champion: final ? final.winnerId : null,
    totalRounds: maxRound
  };
}

function serializeTeam(team, opts = {}) {
  const isHost = Boolean(opts.isHost);
  const isOwn = opts.teamId && opts.teamId === team.id;
  const data = {
    id: team.id,
    name: team.name,
    group: team.group_name || null,
    status: team.status,
    captainName: team.captain_name || '',
    players: (team.players || []).map((player) => ({
      id: player.id,
      name: player.name,
      number: player.number,
      position: player.position || ''
    })),
    createdAt: team.created_at
  };
  if (isHost) {
    data.code = team.code;
    data.captainPhone = team.captain_phone || '';
  } else if (isOwn) {
    data.code = team.code;
  }
  return data;
}

function serializeMatch(match, teamMap) {
  const teamA = match.team_a_id ? teamMap.get(match.team_a_id) : null;
  const teamB = match.team_b_id ? teamMap.get(match.team_b_id) : null;
  return {
    id: match.id,
    stage: match.stage,
    stageLabel: stageLabel(match.stage),
    group: match.group_name || null,
    round: match.round || null,
    bracketRound: match.bracket_round || null,
    bracketSlot: match.bracket_slot || null,
    teamA: teamA ? { id: teamA.id, name: teamA.name } : null,
    teamB: teamB ? { id: teamB.id, name: teamB.name } : null,
    scoreA: match.score_a,
    scoreB: match.score_b,
    penaltyA: match.penalty_a,
    penaltyB: match.penalty_b,
    status: match.status,
    kickoff: match.kickoff,
    venueId: match.venue_id,
    notes: match.notes || '',
    winnerId: matchWinner(match)
  };
}

function buildView(tournament, opts = {}) {
  const viewer = opts.viewer || 'public';
  const isHost = viewer === 'host';
  const ownTeamId = opts.teamId || null;
  const allTeams = getTeams(tournament.id);
  const allTeamMap = new Map(allTeams.map((team) => [team.id, team]));
  const venues = getVenues(tournament.id);
  const venueMap = new Map(venues.map((venue) => [venue.id, venue]));
  const matches = getMatches(tournament.id);

  const visibleTeams = isHost
    ? allTeams
    : allTeams.filter((team) => team.status === 'approved' || (ownTeamId && team.id === ownTeamId));

  const groups = buildGroups(tournament, visibleTeams, matches, { isHost, teamId: ownTeamId });

  const serializedMatches = matches.map((match) => {
    const view = serializeMatch(match, allTeamMap);
    view.venue = match.venue_id && venueMap.get(match.venue_id)
      ? { id: venueMap.get(match.venue_id).id, name: venueMap.get(match.venue_id).name, address: venueMap.get(match.venue_id).address || '' }
      : null;
    return view;
  });

  const bracket = buildBracket(matches, allTeamMap);

  let qualifiers = [];
  if (tournament.format === 'knockout') {
    qualifiers = allTeams
      .filter((team) => team.status === 'approved')
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((team) => ({ id: team.id, name: team.name, group: null, position: null }));
  } else {
    const perGroup = Math.max(1, tournament.qualifiers_per_group || 1);
    for (let position = 1; position <= perGroup; position += 1) {
      for (const group of groups) {
        const row = group.standings[position - 1];
        if (row) qualifiers.push({ id: row.teamId, name: row.name, group: group.name, position });
      }
    }
  }

  let nextMatch = null;
  if (ownTeamId) {
    const ownMatches = serializedMatches
      .filter((match) => (match.teamA && match.teamA.id === ownTeamId) || (match.teamB && match.teamB.id === ownTeamId))
      .sort((a, b) => {
        const at = a.kickoff ? new Date(a.kickoff).getTime() : Infinity;
        const bt = b.kickoff ? new Date(b.kickoff).getTime() : Infinity;
        return at - bt;
      });
    nextMatch = ownMatches.find((match) => match.status === 'scheduled' || match.status === 'live')
      || null;
  }

  return {
    tournament: {
      id: tournament.id,
      name: tournament.name,
      format: tournament.format,
      status: tournament.status,
      publicCode: tournament.public_code,
      hostCode: isHost ? tournament.host_code : undefined,
      groupCount: tournament.group_count,
      qualifiersPerGroup: tournament.qualifiers_per_group,
      matchMinutes: matchMinutes(tournament),
      restMinutes: restMinutes(tournament),
      points: {
        win: tournament.points_win,
        draw: tournament.points_draw,
        loss: tournament.points_loss
      },
      tiebreakOrder: tournament.tiebreak_order || 'goal_diff,goals_for,name',
      createdAt: tournament.created_at,
      updatedAt: tournament.updated_at
    },
    viewer,
    venues,
    teams: visibleTeams.map((team) => serializeTeam(team, { isHost, teamId: ownTeamId })),
    groups,
    matches: serializedMatches,
    bracket,
    qualifiers,
    activity: isHost ? getActivity(tournament.id, 20) : undefined,
    nextMatch
  };
}

function requireHost(req) {
  const code = req.headers['x-host-code'];
  if (!code) throw httpError(401, 'Host code required.');
  const tournament = getTournamentByHostCode(code);
  if (!tournament) throw httpError(401, 'That host code does not match a tournament.');
  return tournament;
}

function touchTournament(id) {
  db.prepare('UPDATE tournaments SET updated_at = ? WHERE id = ?').run(nowISO(), id);
}

function createTournament({ name, format, hostName }) {
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) throw httpError(400, 'Give the tournament a name.');
  if (cleanName.length > 80) throw httpError(400, 'Tournament name is too long.');
  const cleanFormat = format === 'knockout' ? 'knockout' : 'groups_knockout';
  const id = uid('t');
  const now = nowISO();
  const hostCode = uniqueTournamentCode('HOST');
  const publicCode = uniqueTournamentCode('CUP');
  db.prepare(`
    INSERT INTO tournaments (id, name, format, status, host_code, public_code, group_count, qualifiers_per_group,
      points_win, points_draw, points_loss, created_at, updated_at)
    VALUES (?, ?, ?, 'registration', ?, ?, 2, 2, 3, 1, 0, ?, ?)
  `).run(id, cleanName, cleanFormat, hostCode, publicCode, now, now);
  const tournament = getTournamentById(id);
  logActivity(id, 'Tournament created', `${cleanName} · ${cleanFormat === 'knockout' ? 'knockout only' : 'groups + knockout'}`);
  return { tournament, hostCode, publicCode, hostName: hostName || '' };
}

function joinTeam({ publicCode, teamName, captainName, captainPhone, players }) {
  const tournament = getTournamentByPublicCode(publicCode);
  if (!tournament) throw httpError(404, 'No tournament matches that public code.');
  if (tournament.status === 'completed') throw httpError(400, 'This tournament is already complete.');
  const cleanName = String(teamName || '').trim();
  if (cleanName.length < 2) throw httpError(400, 'Enter your team name.');
  if (cleanName.length > 60) throw httpError(400, 'Team name is too long.');

  const clash = db.prepare('SELECT 1 FROM teams WHERE tournament_id = ? AND LOWER(name) = LOWER(?)').get(tournament.id, cleanName);
  if (clash) throw httpError(409, 'A team with that name has already registered.');

  const id = uid('team');
  const code = uniqueTeamCode(cleanName);
  const now = nowISO();
  db.prepare(`
    INSERT INTO teams (id, tournament_id, name, code, captain_name, captain_phone, status, group_name, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, ?, ?)
  `).run(id, tournament.id, cleanName, code, String(captainName || '').trim().slice(0, 80), String(captainPhone || '').trim().slice(0, 30), now, now);

  if (Array.isArray(players)) savePlayers(id, players);
  touchTournament(tournament.id);
  logActivity(tournament.id, 'Team registered', `${cleanName} is waiting for approval.`);
  return { team: db.prepare('SELECT * FROM teams WHERE id = ?').get(id), tournament };
}

function savePlayers(teamId, players) {
  if (!Array.isArray(players)) return;
  if (players.length > 40) throw httpError(400, 'That is more than 40 players.');
  const clean = players
    .map((player) => ({
      name: String(player && player.name || '').trim().slice(0, 60),
      number: normalizeShirt(player && player.number),
      position: String(player && player.position || '').trim().slice(0, 20)
    }))
    .filter((player) => player.name);

  db.prepare('DELETE FROM players WHERE team_id = ?').run(teamId);
  const now = nowISO();
  const insert = db.prepare('INSERT INTO players (id, team_id, name, number, position, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  for (const player of clean) insert.run(uid('p'), teamId, player.name, player.number, player.position, now);
}

function normalizeShirt(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 99) return null;
  return number;
}

function drawGroups(tournament, groupCount, qualifiersPerGroup, options = {}) {
  const count = Number(groupCount);
  if (!Number.isInteger(count) || count < 1 || count > 8) throw httpError(400, 'Group count must be between 1 and 8.');
  const finished = db.prepare(`
    SELECT COUNT(*) AS count FROM matches WHERE tournament_id = ? AND stage = 'group' AND status = 'finished'
  `).get(tournament.id).count;
  requireAcknowledgement(finished > 0 && !options.acknowledgeResults,
    'Group results already exist. Confirm that you want to discard them before redrawing the groups.');
  const qualifiers = qualifiersPerGroup === undefined || qualifiersPerGroup === null || qualifiersPerGroup === ''
    ? tournament.qualifiers_per_group
    : Number(qualifiersPerGroup);
  if (!Number.isInteger(qualifiers) || qualifiers < 1 || qualifiers > 8) throw httpError(400, 'Qualifiers per group must be between 1 and 8.');
  const approved = db.prepare("SELECT * FROM teams WHERE tournament_id = ? AND status = 'approved' ORDER BY created_at").all(tournament.id);
  if (approved.length < 2) throw httpError(400, 'Approve at least two teams before drawing groups.');
  if (approved.length < count) throw httpError(400, `You need at least ${count} approved teams for ${count} groups.`);

  const shuffled = approved.slice();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  transaction(() => {
    db.prepare('DELETE FROM matches WHERE tournament_id = ? AND stage = ?').run(tournament.id, 'group');
    const updateTeam = db.prepare('UPDATE teams SET group_name = ?, updated_at = ? WHERE id = ?');
    const now = nowISO();
    shuffled.forEach((team, index) => {
      const round = Math.floor(index / count);
      const offset = index % count;
      const groupIndex = round % 2 === 0 ? offset : count - 1 - offset;
      updateTeam.run(GROUP_LETTERS[groupIndex], now, team.id);
    });
    db.prepare('UPDATE tournaments SET group_count = ?, qualifiers_per_group = ?, updated_at = ? WHERE id = ?')
      .run(count, qualifiers, now, tournament.id);
  });
  logActivity(tournament.id, 'Groups drawn', `${shuffled.length} teams across ${count} groups.`);
  return { groups: count, qualifiers, teams: shuffled.length };
}

function roundRobin(teamIds) {
  const list = teamIds.slice();
  if (list.length % 2 === 1) list.push(null);
  const rounds = [];
  const n = list.length;
  for (let round = 0; round < n - 1; round += 1) {
    const pairs = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a && b) pairs.push([a, b]);
    }
    rounds.push(pairs);
    const fixed = list[0];
    const rest = list.slice(1);
    rest.unshift(rest.pop());
    list.splice(0, list.length, fixed, ...rest);
  }
  return rounds;
}

function generateGroupFixtures(tournament, options = {}) {
  if (tournament.format === 'knockout') throw httpError(400, 'This tournament is knockout only.');
  const finished = db.prepare(`
    SELECT COUNT(*) AS count FROM matches WHERE tournament_id = ? AND stage = 'group' AND status = 'finished'
  `).get(tournament.id).count;
  requireAcknowledgement(finished > 0 && !options.acknowledgeResults,
    'Finished group results would be lost. Confirm the regeneration before continuing.');
  const approved = db.prepare(`
    SELECT * FROM teams WHERE tournament_id = ? AND status = 'approved' AND group_name IS NOT NULL
    ORDER BY group_name, created_at
  `).all(tournament.id);
  if (!approved.length) throw httpError(400, 'Draw groups and approve teams first.');

  const byGroup = new Map();
  for (const team of approved) {
    if (!byGroup.has(team.group_name)) byGroup.set(team.group_name, []);
    byGroup.get(team.group_name).push(team.id);
  }

  let created = 0;
  transaction(() => {
    db.prepare('DELETE FROM matches WHERE tournament_id = ? AND stage = ?').run(tournament.id, 'group');
    const insert = db.prepare(`
      INSERT INTO matches (id, tournament_id, stage, group_name, round, team_a_id, team_b_id, status, created_at, updated_at)
      VALUES (?, ?, 'group', ?, ?, ?, ?, 'scheduled', ?, ?)
    `);
    const now = nowISO();
    const groups = Array.from(byGroup.keys()).sort();
    for (const group of groups) {
      const rounds = roundRobin(byGroup.get(group));
      rounds.forEach((pairs, roundIndex) => {
        for (const [a, b] of pairs) {
          insert.run(uid('m'), tournament.id, group, roundIndex + 1, a, b, now, now);
          created += 1;
        }
      });
    }
    db.prepare("UPDATE tournaments SET status = CASE WHEN status IN ('draft','registration') THEN 'group_stage' ELSE status END, updated_at = ? WHERE id = ?").run(now, tournament.id);
  });
  logActivity(tournament.id, 'Group fixtures generated', `${created} matches created.`);
  return { created };
}

function generateKnockout(tournament, teamIds, options = {}) {
  const finished = db.prepare(`
    SELECT COUNT(*) AS count FROM matches WHERE tournament_id = ? AND stage != 'group' AND status = 'finished'
  `).get(tournament.id).count;
  requireAcknowledgement(finished > 0 && !options.acknowledgeResults,
    'Finished knockout results would be lost. Confirm the regeneration before continuing.');
  const ids = Array.isArray(teamIds) ? teamIds.filter(Boolean) : [];
  if (ids.length < 2) throw httpError(400, 'At least two teams are needed for a knockout bracket.');
  if (ids.length > 64) throw httpError(400, 'This bracket supports up to 64 teams.');
  if (new Set(ids).size !== ids.length) throw httpError(400, 'Duplicate teams in the bracket.');

  const approvedIds = new Set(db.prepare("SELECT id FROM teams WHERE tournament_id = ? AND status = 'approved'").all(tournament.id).map((row) => row.id));
  for (const id of ids) {
    if (!approvedIds.has(id)) throw httpError(400, 'Every bracket team must be approved.');
  }

  const size = 2 ** Math.ceil(Math.log2(ids.length));
  const totalRounds = Math.log2(size);
  const order = seedOrder(size);
  const now = nowISO();

  transaction(() => {
    db.prepare("DELETE FROM matches WHERE tournament_id = ? AND stage != 'group'").run(tournament.id);
    const insert = db.prepare(`
      INSERT INTO matches (id, tournament_id, stage, round, bracket_round, bracket_slot,
        team_a_id, team_b_id, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (let round = 1; round <= totalRounds; round += 1) {
      const stage = roundStage(totalRounds, round);
      const matchCount = size / (2 ** round);
      for (let slot = 0; slot < matchCount; slot += 1) {
        let teamA = null;
        let teamB = null;
        let status = 'scheduled';
        if (round === 1) {
          const seedA = order[slot * 2];
          const seedB = order[slot * 2 + 1];
          teamA = ids[seedA - 1] || null;
          teamB = ids[seedB - 1] || null;
          if (teamA && !teamB) status = 'bye';
          if (!teamA && teamB) { teamA = teamB; teamB = null; status = 'bye'; }
          if (!teamA && !teamB) continue;
        }
        insert.run(uid('m'), tournament.id, stage, round, round, slot, teamA, teamB, status, now, now);
      }
    }

    db.prepare("UPDATE tournaments SET status = 'knockout', updated_at = ? WHERE id = ?").run(now, tournament.id);
  });

  syncKnockout(tournament.id);
  logActivity(tournament.id, 'Knockout bracket generated', `${ids.length} teams across ${totalRounds} rounds.`);
  return { teams: ids.length, bracketSize: size, rounds: totalRounds };
}

function syncKnockout(tournamentId) {
  const matches = db.prepare(`
    SELECT * FROM matches WHERE tournament_id = ? AND stage != 'group'
    ORDER BY bracket_round, bracket_slot
  `).all(tournamentId);
  if (!matches.length) return;

  const byKey = new Map(matches.map((match) => [`${match.bracket_round}:${match.bracket_slot}`, match]));
  const totalRounds = Math.max(...matches.map((match) => match.bracket_round || 1));
  const now = nowISO();
  const update = db.prepare(`
    UPDATE matches SET team_a_id = ?, team_b_id = ?, score_a = NULL, score_b = NULL,
      penalty_a = NULL, penalty_b = NULL, status = 'scheduled', updated_at = ?
    WHERE id = ?
  `);
  const setBye = db.prepare("UPDATE matches SET status = 'bye', score_a = NULL, score_b = NULL, penalty_a = NULL, penalty_b = NULL, updated_at = ? WHERE id = ?");
  const setScheduled = db.prepare("UPDATE matches SET status = 'scheduled', updated_at = ? WHERE id = ?");

  for (const match of matches) {
    if (match.bracket_round !== 1) continue;
    const hasA = Boolean(match.team_a_id);
    const hasB = Boolean(match.team_b_id);
    if ((hasA && !hasB) || (!hasA && hasB)) {
      if (match.status !== 'bye') setBye.run(now, match.id);
      if (!hasA && hasB) {
        db.prepare('UPDATE matches SET team_a_id = ?, team_b_id = NULL WHERE id = ?').run(match.team_b_id, match.id);
      }
    } else if (hasA && hasB && match.status === 'bye') {
      setScheduled.run(now, match.id);
    }
  }

  for (let round = 2; round <= totalRounds; round += 1) {
    const count = 2 ** (totalRounds - round);
    for (let slot = 0; slot < count; slot += 1) {
      const match = byKey.get(`${round}:${slot}`);
      if (!match) continue;
      const feederA = byKey.get(`${round - 1}:${slot * 2}`);
      const feederB = byKey.get(`${round - 1}:${slot * 2 + 1}`);
      const teamA = matchWinner(feederA);
      const teamB = matchWinner(feederB);
      if (match.team_a_id !== teamA || match.team_b_id !== teamB) {
        update.run(teamA, teamB, now, match.id);
        match.team_a_id = teamA;
        match.team_b_id = teamB;
        match.score_a = null;
        match.score_b = null;
        match.penalty_a = null;
        match.penalty_b = null;
        match.status = 'scheduled';
      }
    }
  }
}

function groupMatchup(tournament, groupName, teamA, teamB) {
  const rows = db.prepare('SELECT id, group_name FROM teams WHERE tournament_id = ? AND id IN (?, ?)').all(tournament.id, teamA, teamB);
  if (rows.length !== 2) throw httpError(400, 'Both teams must belong to this tournament.');
  let group = groupName || null;
  if (!group) {
    const groups = new Set(rows.map((row) => row.group_name));
    if (groups.size !== 1 || !rows[0].group_name) throw httpError(400, 'Choose a group that both teams belong to.');
    group = rows[0].group_name;
  }
  if (!GROUP_LETTERS.slice(0, tournament.group_count).includes(group)) throw httpError(400, 'Unknown group.');
  if (rows.some((row) => row.group_name !== group)) throw httpError(400, 'Both teams must be in the selected group. Move one team first.');
  return group;
}

function createMatch(tournament, body) {
  const stage = body.stage === 'group' ? 'group' : (body.stage || 'group');
  if (stage !== 'group') throw httpError(400, 'Knockout matches are created by generating the bracket.');
  const teamA = body.teamAId || null;
  const teamB = body.teamBId || null;
  if (!teamA || !teamB) throw httpError(400, 'Choose both teams.');
  if (teamA === teamB) throw httpError(400, 'A team cannot play itself.');
  const approved = new Set(db.prepare("SELECT id FROM teams WHERE tournament_id = ? AND status = 'approved'").all(tournament.id).map((row) => row.id));
  if (!approved.has(teamA) || !approved.has(teamB)) throw httpError(400, 'Both teams must be approved.');
  const groupName = groupMatchup(tournament, body.group || null, teamA, teamB);
  const kickoff = parseDate(body.kickoff);
  const venueId = body.venueId || null;
  assertScheduleConflict(tournament, { kickoff, venueId, teamAId: teamA, teamBId: teamB });

  const id = uid('m');
  const now = nowISO();
  db.prepare(`
    INSERT INTO matches (id, tournament_id, stage, group_name, round, team_a_id, team_b_id, score_a, score_b,
      status, kickoff, venue_id, notes, created_at, updated_at)
    VALUES (?, ?, 'group', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, tournament.id, groupName, Number(body.round) || 1, teamA, teamB,
    nullableScore(body.scoreA), nullableScore(body.scoreB),
    normalizeMatchStatus(body.status), kickoff, venueId,
    String(body.notes || '').slice(0, 500), now, now
  );
  touchTournament(tournament.id);
  logActivity(tournament.id, 'Match added', groupName ? `Group ${groupName}` : 'Knockout match');
  return db.prepare('SELECT * FROM matches WHERE id = ?').get(id);
}

function nullableScore(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 999) throw httpError(400, 'Scores must be whole numbers.');
  return n;
}

function normalizeMatchStatus(value) {
  const allowed = ['scheduled', 'live', 'finished', 'bye'];
  return allowed.includes(value) ? value : 'scheduled';
}

function updateMatch(tournament, match, body) {
  const stage = match.stage;
  const teamA = stage === 'group' && body.teamAId !== undefined ? body.teamAId || null : match.team_a_id;
  const teamB = stage === 'group' && body.teamBId !== undefined ? body.teamBId || null : match.team_b_id;
  if (stage === 'group' && (!teamA || !teamB)) throw httpError(400, 'Choose both teams.');
  if (teamA && teamB && teamA === teamB) throw httpError(400, 'A team cannot play itself.');

  const scoreA = body.scoreA !== undefined ? nullableScore(body.scoreA) : match.score_a;
  const scoreB = body.scoreB !== undefined ? nullableScore(body.scoreB) : match.score_b;
  const penaltyA = body.penaltyA !== undefined ? nullableScore(body.penaltyA) : match.penalty_a;
  const penaltyB = body.penaltyB !== undefined ? nullableScore(body.penaltyB) : match.penalty_b;
  const status = body.status !== undefined ? normalizeMatchStatus(body.status) : match.status;

  if (status === 'finished') {
    if (scoreA === null || scoreB === null) throw httpError(400, 'Add both scores before marking the match as full time.');
    if (stage !== 'group') {
      if (!teamA || !teamB) throw httpError(400, 'Both teams must be decided by the earlier rounds before this match can be finished.');
      if (scoreA === scoreB) {
        if (penaltyA === null || penaltyB === null) throw httpError(400, 'A knockout match cannot end level. Add the penalty shootout score.');
        if (penaltyA === penaltyB) throw httpError(400, 'The penalty shootout needs a winner.');
      }
    }
  }

  let groupName = body.group !== undefined ? (body.group || null) : match.group_name;
  if (stage === 'group') groupName = groupMatchup(tournament, groupName, teamA, teamB);
  const round = body.round !== undefined ? (Number(body.round) || 1) : match.round;
  const kickoff = body.kickoff !== undefined ? parseDate(body.kickoff) : match.kickoff;
  const venueId = body.venueId !== undefined ? (body.venueId || null) : match.venue_id;
  const notes = body.notes !== undefined ? String(body.notes || '').slice(0, 500) : match.notes;

  if (venueId) {
    const venue = db.prepare('SELECT 1 FROM venues WHERE id = ? AND tournament_id = ?').get(venueId, tournament.id);
    if (!venue) throw httpError(400, 'That venue does not belong to this tournament.');
  }

  assertScheduleConflict(tournament, { kickoff, venueId, teamAId: teamA, teamBId: teamB }, match.id);

  const resultChanged = scoreA !== match.score_a
    || scoreB !== match.score_b
    || penaltyA !== match.penalty_a
    || penaltyB !== match.penalty_b
    || status !== match.status
    || teamA !== match.team_a_id
    || teamB !== match.team_b_id
    || groupName !== match.group_name;
  if (match.status === 'finished' && resultChanged && body.acknowledgeResult !== true) {
    throw httpError(409, 'This match already has a recorded result. Confirm the change before overwriting it.');
  }

  const downstream = stage !== 'group'
    ? db.prepare(`
        SELECT id FROM matches
        WHERE tournament_id = ? AND stage != 'group' AND bracket_round > ?
          AND (score_a IS NOT NULL OR score_b IS NOT NULL)
      `).all(tournament.id, match.bracket_round || 1).map((row) => row.id)
    : [];

  db.prepare(`
    UPDATE matches SET group_name = ?, round = ?, team_a_id = ?, team_b_id = ?, score_a = ?, score_b = ?,
      penalty_a = ?, penalty_b = ?, status = ?, kickoff = ?, venue_id = ?, notes = ?, updated_at = ?
    WHERE id = ?
  `).run(groupName, round, teamA, teamB, scoreA, scoreB, penaltyA, penaltyB, status, kickoff, venueId, notes, nowISO(), match.id);

  if (stage !== 'group') syncKnockout(tournament.id);
  touchTournament(tournament.id);
  if (stage === 'final') syncTournamentCompletion(tournament.id);

  if (downstream.length) {
    const stale = db.prepare(`
      SELECT COUNT(*) AS count FROM matches
      WHERE id IN (${downstream.map(() => '?').join(',')}) AND (score_a IS NOT NULL OR score_b IS NOT NULL)
    `).get(...downstream).count;
    if (stale === 0) {
      logActivity(tournament.id, 'Downstream results cleared', 'Changing an earlier knockout result removed dependent scores.');
    }
  }

  if (status === 'finished' && match.status !== 'finished') {
    logActivity(tournament.id, 'Result saved', `${stageLabel(stage)} · ${scoreA}-${scoreB}`);
  } else if (match.status === 'finished' && status !== 'finished') {
    logActivity(tournament.id, 'Result reopened', `${stageLabel(stage)} result was reopened.`);
  } else if (match.status === 'finished' && resultChanged) {
    logActivity(tournament.id, 'Result corrected', `${stageLabel(stage)} · ${scoreA}-${scoreB}`);
  } else if (kickoff !== match.kickoff) {
    logActivity(tournament.id, 'Match rescheduled', `${stageLabel(stage)} kickoff updated.`);
  } else {
    logActivity(tournament.id, 'Match updated', stageLabel(stage));
  }
  return db.prepare('SELECT * FROM matches WHERE id = ?').get(match.id);
}

function autoSchedule(tournament, { startAt, intervalMinutes, venueIds }) {
  const start = parseDate(startAt);
  if (!start) throw httpError(400, 'Choose a starting date and time.');
  const interval = Number(intervalMinutes);
  if (!Number.isInteger(interval) || interval < 5 || interval > 720) throw httpError(400, 'Interval must be between 5 and 720 minutes.');
  const durationMs = matchMinutes(tournament) * 60000;
  const restMs = restMinutes(tournament) * 60000;

  let venues = Array.isArray(venueIds) ? venueIds.filter(Boolean) : [];
  if (!venues.length) {
    venues = getVenues(tournament.id).map((venue) => venue.id);
  }
  if (!venues.length) venues = [null];
  const validVenues = new Set(getVenues(tournament.id).map((venue) => venue.id));
  for (const id of venues) {
    if (id !== null && !validVenues.has(id)) throw httpError(400, 'One of those venues is not part of this tournament.');
  }

  const unscheduled = db.prepare(`
    SELECT * FROM matches WHERE tournament_id = ? AND kickoff IS NULL AND status NOT IN ('bye', 'finished')
    ORDER BY CASE WHEN stage = 'group' THEN 0 ELSE 1 END, group_name, COALESCE(round, 0),
      COALESCE(bracket_round, 0), COALESCE(bracket_slot, 0), created_at
  `).all(tournament.id);
  // A knockout match cannot receive a time until both feeder results decide its teams.
  const pending = unscheduled.filter((match) => match.stage === 'group' || (match.team_a_id && match.team_b_id));
  const deferred = unscheduled.length - pending.length;
  if (!pending.length) {
    throw httpError(400, deferred
      ? 'No matches are ready yet. Finish the earlier knockout rounds first.'
      : 'Every match already has a kickoff time.');
  }

  const base = new Date(start).getTime();
  const update = db.prepare('UPDATE matches SET kickoff = ?, venue_id = COALESCE(venue_id, ?), updated_at = ? WHERE id = ?');
  const now = nowISO();

  const venueIntervals = new Map();
  const teamIntervals = new Map();
  const addInterval = (map, key, window) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(window);
  };

  const existing = db.prepare(`
    SELECT kickoff, venue_id, team_a_id, team_b_id FROM matches
    WHERE tournament_id = ? AND kickoff IS NOT NULL AND status != 'bye'
  `).all(tournament.id);
  for (const match of existing) {
    const window = matchWindow(match, tournament);
    if (!window) continue;
    addInterval(venueIntervals, match.venue_id, window);
    addInterval(teamIntervals, match.team_a_id, window);
    addInterval(teamIntervals, match.team_b_id, window);
  }

  const venueFits = (venueId, startMs) => {
    if (!venueId) return true;
    const endMs = startMs + durationMs;
    return !(venueIntervals.get(venueId) || []).some((window) => startMs < window.end && window.start < endMs);
  };
  const teamFits = (teamId, startMs) => {
    if (!teamId) return true;
    const endMs = startMs + durationMs;
    return !(teamIntervals.get(teamId) || []).some((window) => startMs < window.end + restMs && window.start < endMs + restMs);
  };

  const usedSlots = new Set();
  let scheduled = 0;
  let slotIndex = 0;
  const maxSlots = Math.min(5000, pending.length * 12 + existing.length + 64);

  transaction(() => {
    while (pending.length && slotIndex < maxSlots) {
      const time = base + slotIndex * interval * 60000;

      for (const venue of venues) {
        const index = pending.findIndex((match) => {
          const matchVenue = match.venue_id || venue;
          if (!venueFits(matchVenue, time)) return false;
          return teamFits(match.team_a_id, time) && teamFits(match.team_b_id, time);
        });
        if (index === -1) continue;

        const match = pending.splice(index, 1)[0];
        const matchVenue = match.venue_id || venue;
        const kickoff = new Date(time).toISOString();
        update.run(kickoff, matchVenue, now, match.id);
        const window = { start: time, end: time + durationMs };
        addInterval(venueIntervals, matchVenue, window);
        addInterval(teamIntervals, match.team_a_id, window);
        addInterval(teamIntervals, match.team_b_id, window);
        usedSlots.add(time);
        scheduled += 1;
      }

      slotIndex += 1;
    }

    if (pending.length) {
      throw httpError(409, `Could not find a conflict-free slot for every match with ${matchMinutes(tournament)}-minute matches and ${restMinutes(tournament)} minutes of rest. Try a later start time or more venues.`);
    }
  });

  logActivity(tournament.id, 'Matches auto-scheduled', `${scheduled} matches placed${deferred ? `, ${deferred} waiting on earlier results` : ''}.`);
  return { scheduled, deferred, slots: usedSlots.size };
}

function rotateHostCode(tournament) {
  const hostCode = uniqueTournamentCode('HOST');
  db.prepare('UPDATE tournaments SET host_code = ?, updated_at = ? WHERE id = ?')
    .run(hostCode, nowISO(), tournament.id);
  logActivity(tournament.id, 'Host code rotated', 'The previous host code stopped working.');
  return { hostCode, tournament: getTournamentById(tournament.id) };
}

module.exports = {
  uid,
  nowISO,
  randomToken,
  uniqueTeamCode,
  uniqueTournamentCode,
  touchTournament,
  logActivity,
  getActivity,
  httpError,
  getTournamentByHostCode,
  getTournamentByPublicCode,
  getTournamentById,
  getTeamByCode,
  getTeams,
  getVenues,
  getMatches,
  getPlayers,
  buildView,
  serializeTeam,
  computeStandings,
  matchWinner,
  requireHost,
  createTournament,
  joinTeam,
  savePlayers,
  drawGroups,
  generateGroupFixtures,
  generateKnockout,
  syncKnockout,
  syncTournamentCompletion,
  createMatch,
  updateMatch,
  autoSchedule,
  rotateHostCode,
  parseDate,
  nullableScore,
  normalizeMatchStatus,
  stageLabel,
  matchMinutes,
  restMinutes,
  assertScheduleConflict,
  GROUP_LETTERS,
  isPowerOfTwo
};
