'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { db, ready, refresh, acquireLock, persist, storageInfo } = require('./db');
const { seedDemo } = require('./seed');
const domain = require('./domain');
const season = require('./season');

// A single malformed request must never take the whole server down. Log and
// keep serving; the affected request already failed on its own.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 1024 * 1024;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ')
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json'
};

/* --------------------------------------------------------------------------
   Lightweight in-process rate limiting.
   A hosted database would share these counters; per-instance limits still stop
   the common case of hammering a live serverless instance to guess a code.
   -------------------------------------------------------------------------- */
const API_WINDOW_MS = 5 * 60 * 1000;
const AUTH_WINDOW_MS = 10 * 60 * 1000;
const AUTH_FAILURE_LIMIT = 12;
const buckets = new Map();

function clientIp(req) {
  // Only trust forwarding headers when we are actually behind a managed proxy.
  // On a bare Node deployment these headers are attacker-controlled and would
  // let a client rotate its identity to bypass the rate limiter.
  const behindProxy = Boolean(process.env.VERCEL) || process.env.TRUST_PROXY === '1';
  if (behindProxy) {
    const real = req.headers['x-real-ip'];
    if (real) return String(real).trim();
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) return String(forwarded).split(',')[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function bucketFor(key) {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now };
    buckets.set(key, bucket);
  }
  return bucket;
}

function hit(key, windowMs) {
  const bucket = bucketFor(key);
  bucket.count += 1;
  if (bucket.resetAt <= Date.now()) bucket.resetAt = Date.now() + windowMs;
  if (buckets.size > 5000) {
    const now = Date.now();
    for (const [entryKey, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(entryKey);
    }
    // Hard cap so a flood of spoofed identities cannot grow unbounded.
    if (buckets.size > 20000) buckets.clear();
  }
  return bucket;
}

function authFailureKey(req) {
  return `authfail:${clientIp(req)}`;
}

function authRetryAfter(req) {
  const bucket = buckets.get(authFailureKey(req));
  if (!bucket || bucket.resetAt <= Date.now()) return 0;
  if (bucket.count < AUTH_FAILURE_LIMIT) return 0;
  return Math.max(1, Math.ceil((bucket.resetAt - Date.now()) / 1000));
}

function recordAuthFailure(req) {
  const bucket = bucketFor(authFailureKey(req));
  if (bucket.count === 0) bucket.resetAt = Date.now() + AUTH_WINDOW_MS;
  bucket.count += 1;
}

function clearAuthFailures(req) {
  buckets.delete(authFailureKey(req));
}

function isCredentialPath(pathname) {
  return pathname.startsWith('/api/host')
    || pathname.startsWith('/api/team/')
    || pathname === '/api/teams/join'
    || pathname === '/api/season/captain/login'
    || pathname.startsWith('/api/season/admin')
    || /^\/api\/tournaments\/[A-Za-z0-9-]+$/.test(pathname);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType && !contentType.split(';')[0].trim().includes('application/json')) {
      const err = new Error('Request body must use application/json.');
      err.status = 415;
      reject(err);
      return;
    }
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        const err = new Error('Request body is too large.');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Request body must be valid JSON.');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, pathname) {
  let relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  try {
    relative = decodeURIComponent(relative);
  } catch {
    res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
    res.end('Bad path');
    return;
  }
  // A decoded NUL byte makes fs.readFile throw synchronously; reject it before
  // it can escape the request listener as an unhandled rejection.
  if (relative.includes('\u0000')) {
    res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
    res.end('Bad path');
    return;
  }
  const filePath = path.resolve(PUBLIC_DIR, relative);
  if (!filePath.startsWith(path.resolve(PUBLIC_DIR) + path.sep) && filePath !== path.join(path.resolve(PUBLIC_DIR), 'index.html')) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }
  try {
    fs.readFile(filePath, (err, data) => {
      if (err) {
        if (err.code === 'ENOENT') {
          // SPA fallback for extensionless paths
          if (!path.extname(relative)) return serveStatic(res, '/');
          res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
        res.end('Server error');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': data.length,
        'Cache-Control': ['.html', '.js', '.css'].includes(ext) ? 'no-store' : 'public, max-age=3600'
      });
      res.end(data);
    });
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad path');
    }
  }
}

function viewFor(tournament, viewer = 'host', teamId = null) {
  return domain.buildView(tournament, { viewer, teamId });
}

function getHostTeam(req, teamId) {
  const tournament = domain.requireHost(req);
  const team = db.prepare('SELECT * FROM teams WHERE id = ? AND tournament_id = ?').get(teamId, tournament.id);
  if (!team) throw domain.httpError(404, 'Team not found.');
  return { tournament, team };
}

function getHostMatch(req, matchId) {
  const tournament = domain.requireHost(req);
  const match = db.prepare('SELECT * FROM matches WHERE id = ? AND tournament_id = ?').get(matchId, tournament.id);
  if (!match) throw domain.httpError(404, 'Match not found.');
  return { tournament, match };
}

function updateTournamentSettings(tournament, body) {
  const name = body.name !== undefined ? String(body.name || '').trim() : tournament.name;
  if (name.length < 2) throw domain.httpError(400, 'Give the tournament a name.');
  if (name.length > 80) throw domain.httpError(400, 'Tournament name is too long.');
  const format = body.format === 'knockout' || body.format === 'groups_knockout'
    ? body.format
    : tournament.format;
  if (format !== tournament.format) {
    const existing = db.prepare('SELECT COUNT(*) AS count FROM matches WHERE tournament_id = ?').get(tournament.id);
    if (existing.count > 0) {
      throw domain.httpError(409, 'The format cannot change after matches exist. Reset the bracket and fixtures first, or create a new tournament.');
    }
  }
  const statuses = ['draft', 'registration', 'group_stage', 'knockout', 'completed'];
  const status = body.status !== undefined && statuses.includes(body.status) ? body.status : tournament.status;
  if (status === 'completed' && tournament.status !== 'completed') {
    const final = db.prepare(`
      SELECT * FROM matches WHERE tournament_id = ? AND stage = 'final'
      ORDER BY bracket_round DESC, bracket_slot DESC LIMIT 1
    `).get(tournament.id);
    if (!final || !domain.matchWinner(final)) {
      throw domain.httpError(409, 'A tournament can only be marked complete after the final has a winner.');
    }
  }
  const groupCount = body.groupCount !== undefined ? Number(body.groupCount) : tournament.group_count;
  if (!Number.isInteger(groupCount) || groupCount < 1 || groupCount > 8) throw domain.httpError(400, 'Group count must be between 1 and 8.');
  if (groupCount !== tournament.group_count) {
    const groupMatches = db.prepare("SELECT COUNT(*) AS count FROM matches WHERE tournament_id = ? AND stage = 'group'").get(tournament.id);
    if (groupMatches.count > 0) {
      throw domain.httpError(409, 'Group count cannot change once group fixtures exist. Redraw the groups instead.');
    }
  }
  const qualifiers = body.qualifiersPerGroup !== undefined ? Number(body.qualifiersPerGroup) : tournament.qualifiers_per_group;
  if (!Number.isInteger(qualifiers) || qualifiers < 1 || qualifiers > 8) throw domain.httpError(400, 'Qualifiers per group must be between 1 and 8.');
  const win = body.pointsWin !== undefined ? Number(body.pointsWin) : tournament.points_win;
  const draw = body.pointsDraw !== undefined ? Number(body.pointsDraw) : tournament.points_draw;
  const loss = body.pointsLoss !== undefined ? Number(body.pointsLoss) : tournament.points_loss;
  for (const [label, value] of [['Win points', win], ['Draw points', draw], ['Loss points', loss]]) {
    if (!Number.isInteger(value) || value < 0 || value > 20) throw domain.httpError(400, `${label} must be between 0 and 20.`);
  }
  const minutes = body.matchMinutes !== undefined ? Number(body.matchMinutes) : domain.matchMinutes(tournament);
  if (!Number.isInteger(minutes) || minutes < 10 || minutes > 180) throw domain.httpError(400, 'Match length must be between 10 and 180 minutes.');
  const rest = body.restMinutes !== undefined ? Number(body.restMinutes) : domain.restMinutes(tournament);
  if (!Number.isInteger(rest) || rest < 0 || rest > 180) throw domain.httpError(400, 'Minimum rest must be between 0 and 180 minutes.');
  const TIEBREAK_ORDERS = ['goal_diff,goals_for,name', 'goals_for,goal_diff,name', 'wins,goal_diff,goals_for,name'];
  const tiebreakOrder = TIEBREAK_ORDERS.includes(body.tiebreakOrder) ? body.tiebreakOrder : (tournament.tiebreak_order || TIEBREAK_ORDERS[0]);

  db.prepare(`
    UPDATE tournaments SET name = ?, format = ?, status = ?, group_count = ?, qualifiers_per_group = ?,
      points_win = ?, points_draw = ?, points_loss = ?, tiebreak_order = ?, match_minutes = ?, rest_minutes = ?, updated_at = ?
    WHERE id = ?
  `).run(name, format, status, groupCount, qualifiers, win, draw, loss, tiebreakOrder, minutes, rest, domain.nowISO(), tournament.id);
  domain.logActivity(tournament.id, 'Settings updated', `${name} · ${format === 'knockout' ? 'knockout only' : 'groups + knockout'}`);
  return domain.getTournamentById(tournament.id);
}

async function handleApi(req, res, url) {
  const method = req.method;
  const pathname = url.pathname;

  // --- Public: create tournament ---
  if (pathname === '/api/tournaments' && method === 'POST') {
    const rl = hit('create-tournament:' + clientIp(req), 60 * 60 * 1000);
    if (rl.count > 20) return sendError(res, 429, 'Too many tournaments created from this connection. Please wait and try again.');
    const body = await readBody(req);
    const created = domain.createTournament({ name: body.name, format: body.format });
    return sendJson(res, 201, {
      hostCode: created.hostCode,
      publicCode: created.publicCode,
      tournament: viewFor(created.tournament, 'host')
    });
  }

  // --- Public: view tournament by public code ---
  let m = pathname.match(/^\/api\/tournaments\/([A-Za-z0-9-]+)$/);
  if (m && method === 'GET') {
    const tournament = domain.getTournamentByPublicCode(m[1]);
    if (!tournament) return sendError(res, 404, 'No tournament matches that public code.');
    return sendJson(res, 200, viewFor(tournament, 'public'));
  }

  // --- Public: captain joins with tournament code ---
  if (pathname === '/api/teams/join' && method === 'POST') {
    const rl = hit('team-join:' + clientIp(req), 60 * 60 * 1000);
    if (rl.count > 40) return sendError(res, 429, 'Too many team submissions from this connection. Please wait and try again.');
    const body = await readBody(req);
    const result = domain.joinTeam({
      publicCode: body.publicCode,
      teamName: body.teamName,
      captainName: body.captainName,
      captainPhone: body.captainPhone,
      players: body.players
    });
    return sendJson(res, 201, {
      team: { id: result.team.id, name: result.team.name, code: result.team.code, status: result.team.status },
      tournament: { id: result.tournament.id, name: result.tournament.name, publicCode: result.tournament.public_code }
    });
  }

  // --- Team dashboard ---
  m = pathname.match(/^\/api\/team\/([A-Za-z0-9-]+)$/);
  if (m && method === 'GET') {
    const team = domain.getTeamByCode(m[1]);
    if (!team) return sendError(res, 404, 'That team code was not found.');
    const tournament = domain.getTournamentById(team.tournament_id);
    if (!tournament) return sendError(res, 404, 'That tournament no longer exists.');
    const view = viewFor(tournament, 'team', team.id);
    view.myTeam = domain.serializeTeam({ ...team, players: domain.getPlayers(team.id) }, { teamId: team.id });
    return sendJson(res, 200, view);
  }

  if (m && method === 'PATCH') {
    const team = domain.getTeamByCode(m[1]);
    if (!team) return sendError(res, 404, 'That team code was not found.');
    const body = await readBody(req);
    const captainName = body.captainName !== undefined ? String(body.captainName || '').slice(0, 80) : team.captain_name;
    const captainPhone = body.captainPhone !== undefined ? String(body.captainPhone || '').slice(0, 30) : team.captain_phone;
    db.prepare('UPDATE teams SET captain_name = ?, captain_phone = ?, updated_at = ? WHERE id = ?')
      .run(captainName, captainPhone, domain.nowISO(), team.id);
    return sendJson(res, 200, { ok: true });
  }

  m = pathname.match(/^\/api\/team\/([A-Za-z0-9-]+)\/squad$/);
  if (m && method === 'PUT') {
    const team = domain.getTeamByCode(m[1]);
    if (!team) return sendError(res, 404, 'That team code was not found.');
    const body = await readBody(req);
    domain.savePlayers(team.id, body.players);
    db.prepare('UPDATE teams SET updated_at = ? WHERE id = ?').run(domain.nowISO(), team.id);
    return sendJson(res, 200, {
      ok: true,
      players: domain.getPlayers(team.id).map((player) => ({
        id: player.id,
        name: player.name,
        number: player.number,
        position: player.position || ''
      }))
    });
  }

  // --- Host: dashboard view ---
  if (pathname === '/api/host/tournament' && method === 'GET') {
    const tournament = domain.requireHost(req);
    return sendJson(res, 200, viewFor(tournament, 'host'));
  }

  if (pathname === '/api/host/tournament' && method === 'PATCH') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    updateTournamentSettings(tournament, body);
    return sendJson(res, 200, viewFor(domain.getTournamentById(tournament.id), 'host'));
  }

  if (pathname === '/api/host/tournament' && method === 'DELETE') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    if (String(body.confirm || '') !== 'DELETE') throw domain.httpError(400, 'Type DELETE to confirm.');
    db.prepare('DELETE FROM tournaments WHERE id = ?').run(tournament.id);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/host/rotate-host-code' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const rotated = domain.rotateHostCode(tournament);
    return sendJson(res, 200, {
      hostCode: rotated.hostCode,
      view: viewFor(rotated.tournament, 'host')
    });
  }

  if (pathname === '/api/host/export' && method === 'GET') {
    const tournament = domain.requireHost(req);
    const teams = domain.getTeams(tournament.id);
    const view = viewFor(tournament, 'host');
    // The host code is the master secret for this tournament: never put it in
    // a file the operator may forward or upload.
    const safeTournament = Object.assign({}, tournament);
    delete safeTournament.host_code;
    const safeView = Object.assign({}, view, { tournament: Object.assign({}, view.tournament) });
    delete safeView.tournament.hostCode;
    const payload = {
      exportedAt: domain.nowISO(),
      tournament: safeTournament,
      teams,
      venues: domain.getVenues(tournament.id),
      matches: domain.getMatches(tournament.id),
      activity: domain.getActivity(tournament.id, 100),
      view: safeView
    };
    const body = JSON.stringify(payload, null, 2);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${tournament.name.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-backup.json"`,
      'Cache-Control': 'no-store'
    });
    res.end(body);
    return;
  }

  // --- Host: teams ---
  if (pathname === '/api/host/teams' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    if (name.length < 2) throw domain.httpError(400, 'Enter a team name.');
    if (name.length > 60) throw domain.httpError(400, 'Team name is too long.');
    const clash = db.prepare('SELECT 1 FROM teams WHERE tournament_id = ? AND LOWER(name) = LOWER(?)').get(tournament.id, name);
    if (clash) throw domain.httpError(409, 'A team with that name already exists.');
    const status = body.status === 'pending' ? 'pending' : 'approved';
    const group = body.group && domain.GROUP_LETTERS.slice(0, tournament.group_count).includes(body.group) ? body.group : null;
    const id = domain.uid('team');
    const now = domain.nowISO();
    db.prepare(`
      INSERT INTO teams (id, tournament_id, name, code, captain_name, captain_phone, status, group_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, tournament.id, name, domain.uniqueTeamCode(name),
      String(body.captainName || '').slice(0, 80), String(body.captainPhone || '').slice(0, 30), status, group, now, now);
    if (Array.isArray(body.players)) domain.savePlayers(id, body.players);
    domain.touchTournament(tournament.id);
    domain.logActivity(tournament.id, 'Team added by host', name);
    return sendJson(res, 201, viewFor(tournament, 'host'));
  }

  m = pathname.match(/^\/api\/host\/teams\/([A-Za-z0-9_-]+)$/);
  if (m && method === 'PATCH') {
    const { tournament, team } = getHostTeam(req, m[1]);
    const body = await readBody(req);
    const name = body.name !== undefined ? String(body.name || '').trim() : team.name;
    if (name.length < 2) throw domain.httpError(400, 'Enter a team name.');
    if (name.length > 60) throw domain.httpError(400, 'Team name is too long.');
    const clash = db.prepare('SELECT 1 FROM teams WHERE tournament_id = ? AND LOWER(name) = LOWER(?) AND id != ?').get(tournament.id, name, team.id);
    if (clash) throw domain.httpError(409, 'Another team already has that name.');
    const statuses = ['pending', 'approved', 'rejected'];
    const status = body.status !== undefined && statuses.includes(body.status) ? body.status : team.status;
    let group = body.group !== undefined ? (body.group || null) : team.group_name;
    if (group && !domain.GROUP_LETTERS.slice(0, tournament.group_count).includes(group)) group = null;
    const captainName = body.captainName !== undefined ? String(body.captainName || '').slice(0, 80) : team.captain_name;
    const captainPhone = body.captainPhone !== undefined ? String(body.captainPhone || '').slice(0, 30) : team.captain_phone;
    db.prepare(`
      UPDATE teams SET name = ?, status = ?, group_name = ?, captain_name = ?, captain_phone = ?, updated_at = ? WHERE id = ?
    `).run(name, status, group, captainName, captainPhone, domain.nowISO(), team.id);
    if (Array.isArray(body.players)) domain.savePlayers(team.id, body.players);
    domain.touchTournament(tournament.id);
    return sendJson(res, 200, viewFor(tournament, 'host'));
  }

  if (m && method === 'DELETE') {
    const { tournament, team } = getHostTeam(req, m[1]);
    const references = db.prepare(`
      SELECT * FROM matches WHERE tournament_id = ? AND (team_a_id = ? OR team_b_id = ?)
    `).all(tournament.id, team.id, team.id);
    const protectedMatch = references.find((match) =>
      match.stage !== 'group' || match.status === 'finished' || match.status === 'live');
    if (protectedMatch) {
      throw domain.httpError(409, protectedMatch.stage !== 'group'
        ? 'This team is part of the knockout bracket. Reset the bracket before deleting it.'
        : 'This team has a result recorded. Reopen or delete those matches before deleting the team.');
    }
    // Only unplayed group fixtures are safe to remove alongside the team.
    const remove = db.prepare('DELETE FROM matches WHERE id = ?');
    for (const match of references) remove.run(match.id);
    db.prepare('DELETE FROM teams WHERE id = ?').run(team.id);
    domain.touchTournament(tournament.id);
    domain.logActivity(tournament.id, 'Team deleted', `${team.name}${references.length ? ` and ${references.length} scheduled fixture(s)` : ''}.`);
    return sendJson(res, 200, viewFor(tournament, 'host'));
  }

  // --- Host: draw & fixtures ---
  if (pathname === '/api/host/draw-groups' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    const result = domain.drawGroups(tournament, body.groupCount, body.qualifiersPerGroup, {
      acknowledgeResults: body.acknowledgeResults === true
    });
    return sendJson(res, 200, { ...result, view: viewFor(domain.getTournamentById(tournament.id), 'host') });
  }

  if (pathname === '/api/host/group-fixtures' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    const result = domain.generateGroupFixtures(tournament, {
      acknowledgeResults: body.acknowledgeResults === true
    });
    return sendJson(res, 200, { ...result, view: viewFor(domain.getTournamentById(tournament.id), 'host') });
  }

  // --- Host: knockout ---
  if (pathname === '/api/host/knockout' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    let ids = Array.isArray(body.teamIds) ? body.teamIds : null;
    if (!ids) {
      const view = viewFor(tournament, 'host');
      ids = view.qualifiers.map((entry) => entry.id);
    }
    const result = domain.generateKnockout(tournament, ids, {
      acknowledgeResults: body.acknowledgeResults === true
    });
    return sendJson(res, 200, { ...result, view: viewFor(domain.getTournamentById(tournament.id), 'host') });
  }

  if (pathname === '/api/host/knockout/reset' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    const finished = db.prepare(`
      SELECT COUNT(*) AS count FROM matches WHERE tournament_id = ? AND stage != 'group' AND status = 'finished'
    `).get(tournament.id).count;
    if (finished > 0 && body.acknowledgeResults !== true) {
      throw domain.httpError(409, 'Finished knockout results would be lost. Confirm the reset before continuing.');
    }
    db.prepare("DELETE FROM matches WHERE tournament_id = ? AND stage != 'group'").run(tournament.id);
    const hasGroup = db.prepare("SELECT 1 FROM matches WHERE tournament_id = ? AND stage = 'group' LIMIT 1").get(tournament.id);
    db.prepare('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?')
      .run(hasGroup ? 'group_stage' : 'registration', domain.nowISO(), tournament.id);
    domain.logActivity(tournament.id, 'Knockout bracket reset', finished ? `${finished} finished result(s) removed.` : 'Bracket removed.');
    return sendJson(res, 200, viewFor(domain.getTournamentById(tournament.id), 'host'));
  }

  // --- Host: matches ---
  if (pathname === '/api/host/matches' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    domain.createMatch(tournament, body);
    return sendJson(res, 201, viewFor(tournament, 'host'));
  }

  m = pathname.match(/^\/api\/host\/matches\/([A-Za-z0-9_-]+)$/);
  if (m && method === 'PATCH') {
    const { tournament, match } = getHostMatch(req, m[1]);
    const body = await readBody(req);
    domain.updateMatch(tournament, match, body);
    return sendJson(res, 200, viewFor(tournament, 'host'));
  }

  if (m && method === 'DELETE') {
    const { tournament, match } = getHostMatch(req, m[1]);
    const body = await readBody(req);
    if (match.status === 'finished' && body.acknowledgeResult !== true) {
      throw domain.httpError(409, 'This match has a recorded result. Confirm that you want to delete it.');
    }
    db.prepare('DELETE FROM matches WHERE id = ?').run(match.id);
    if (match.stage !== 'group') {
      domain.syncKnockout(tournament.id);
      domain.syncTournamentCompletion(tournament.id);
    }
    domain.touchTournament(tournament.id);
    domain.logActivity(tournament.id, 'Match deleted', `${domain.stageLabel(match.stage)}${match.status === 'finished' ? ' · result removed' : ''}.`);
    return sendJson(res, 200, viewFor(tournament, 'host'));
  }

  // --- Host: auto schedule ---
  if (pathname === '/api/host/auto-schedule' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    const result = domain.autoSchedule(tournament, {
      startAt: body.startAt,
      intervalMinutes: body.intervalMinutes,
      venueIds: body.venueIds
    });
    return sendJson(res, 200, { ...result, view: viewFor(tournament, 'host') });
  }

  // --- Season 01 (public/admin/captain) ---
  if (pathname === '/api/season' && method === 'GET') {
    const sec = season.ensureSeason();
    return sendJson(res, 200, { season: season.publicSeasonView(sec) });
  }

  if (pathname === '/api/season/apply' && method === 'POST') {
    const rl = hit('season-apply:' + clientIp(req), 10 * 60 * 1000);
    if (rl.count > 10) return sendError(res, 429, 'Too many applications from this connection. Please wait and try again.');
    const body = await readBody(req);
    const result = season.submitApplication(body);
    return sendJson(res, 201, { ok: true, application: result });
  }

  if (pathname === '/api/season/admin' && method === 'GET') {
    season.requireSeasonAdmin(req);
    const sec = season.ensureSeason();
    return sendJson(res, 200, { season: season.hostSeasonView(sec) });
  }

  if (pathname === '/api/season/admin/settings' && method === 'PATCH') {
    const auth = season.requireSeasonAdmin(req);
    const body = await readBody(req);
    const updated = season.updateSeasonSettings(body, auth.actor);
    return sendJson(res, 200, { ok: true, season: season.hostSeasonView(updated) });
  }

  if (pathname === '/api/season/admin/announcement' && method === 'POST') {
    const auth = season.requireSeasonAdmin(req);
    const sec = season.ensureSeason();
    const body = await readBody(req);
    season.createAnnouncement(sec.id, body, auth.actor);
    return sendJson(res, 201, { ok: true, season: season.hostSeasonView(season.getSeasonById(sec.id)) });
  }

  m = pathname.match(/^\/api\/season\/admin\/announcement\/([A-Za-z0-9_-]+)$/);
  if (m && method === 'DELETE') {
    const auth = season.requireSeasonAdmin(req);
    const sec = season.ensureSeason();
    season.deleteAnnouncement(sec.id, m[1], auth.actor);
    return sendJson(res, 200, { ok: true, season: season.hostSeasonView(season.getSeasonById(sec.id)) });
  }

  m = pathname.match(/^\/api\/season\/admin\/applications\/([A-Za-z0-9_-]+)\/status$/);
  if (m && method === 'POST') {
    const auth = season.requireSeasonAdmin(req);
    const body = await readBody(req);
    season.setApplicationStatus(m[1], String(body.status || ''), body.note || '', auth.actor);
    const sec = season.ensureSeason();
    return sendJson(res, 200, { ok: true, season: season.hostSeasonView(season.getSeasonById(sec.id)) });
  }

  m = pathname.match(/^\/api\/season\/admin\/applications\/([A-Za-z0-9_-]+)$/);
  if (m && method === 'PATCH') {
    const auth = season.requireSeasonAdmin(req);
    const body = await readBody(req);
    season.updateApplicationFields(m[1], body, auth.actor);
    const sec = season.ensureSeason();
    return sendJson(res, 200, { ok: true, season: season.hostSeasonView(season.getSeasonById(sec.id)) });
  }

  m = pathname.match(/^\/api\/season\/admin\/applications\/([A-Za-z0-9_-]+)\/issue-code$/);
  if (m && method === 'POST') {
    const auth = season.requireSeasonAdmin(req);
    const result = season.issueCaptainCode(m[1], auth.actor);
    const sec = season.ensureSeason();
    return sendJson(res, 200, { ok: true, issued: result, season: season.hostSeasonView(season.getSeasonById(sec.id)) });
  }

  m = pathname.match(/^\/api\/season\/admin\/applications\/([A-Za-z0-9_-]+)\/revoke-code$/);
  if (m && method === 'POST') {
    const auth = season.requireSeasonAdmin(req);
    season.revokeCaptainCode(m[1], auth.actor);
    const sec = season.ensureSeason();
    return sendJson(res, 200, { ok: true, season: season.hostSeasonView(season.getSeasonById(sec.id)) });
  }

  m = pathname.match(/^\/api\/season\/admin\/applications\/([A-Za-z0-9_-]+)\/payment$/);
  if (m && method === 'POST') {
    const auth = season.requireSeasonAdmin(req);
    const body = await readBody(req);
    season.setPaymentStatus(m[1], String(body.paymentStatus || ''), body.note || '', auth.actor);
    const sec = season.ensureSeason();
    return sendJson(res, 200, { ok: true, season: season.hostSeasonView(season.getSeasonById(sec.id)) });
  }

  m = pathname.match(/^\/api\/season\/admin\/applications\/([A-Za-z0-9_-]+)\/squad-lock$/);
  if (m && method === 'POST') {
    const auth = season.requireSeasonAdmin(req);
    const body = await readBody(req);
    season.setSquadLock(m[1], Boolean(body.locked), auth.actor);
    const sec = season.ensureSeason();
    return sendJson(res, 200, { ok: true, season: season.hostSeasonView(season.getSeasonById(sec.id)) });
  }

  if (pathname === '/api/season/admin/export' && method === 'GET') {
    season.requireSeasonAdmin(req);
    const sec = season.ensureSeason();
    const csv = season.exportApplicationsCsv(sec.id);
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="season-01-applications.csv"', 'Cache-Control': 'no-store' });
    res.end(csv);
    return;
  }

  if (pathname === '/api/season/admin/analytics' && method === 'GET') {
    season.requireSeasonAdmin(req);
    const sec = season.ensureSeason();
    return sendJson(res, 200, { analytics: season.seasonAnalytics(sec.id) });
  }

  if (pathname === '/api/season/captain/login' && method === 'POST') {
    const rl = hit('captain-login:' + clientIp(req), 10 * 60 * 1000);
    if (rl.count > 15) return sendError(res, 429, 'Too many sign-in attempts. Please wait and try again.');
    const body = await readBody(req);
    const result = season.captainLogin(body);
    return sendJson(res, 200, { ok: true, ...result });
  }

  if (pathname === '/api/season/captain/me' && method === 'GET') {
    const auth = season.requireCaptain(req);
    return sendJson(res, 200, { ok: true, portal: season.captainPortalView(auth.app, auth.season) });
  }

  if (pathname === '/api/season/captain/squad' && method === 'PUT') {
    const auth = season.requireCaptain(req);
    const body = await readBody(req);
    const squad = season.saveCaptainSquad(auth.app, auth.season, body);
    return sendJson(res, 200, { ok: true, squad, portal: season.captainPortalView(auth.app, auth.season) });
  }

  if (pathname === '/api/season/captain/logout' && method === 'POST') {
    try {
      const auth = season.requireCaptain(req);
      db.prepare('UPDATE season_applications SET captain_session_hash=NULL, captain_session_expires_at=NULL, updated_at=? WHERE id=?').run(new Date().toISOString(), auth.app.id);
    } catch (e) { /* ignore */ }
    return sendJson(res, 200, { ok: true });
  }

  // --- Host: venues ---
  if (pathname === '/api/host/venues' && method === 'POST') {
    const tournament = domain.requireHost(req);
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    if (name.length < 2) throw domain.httpError(400, 'Enter a venue name.');
    db.prepare('INSERT INTO venues (id, tournament_id, name, address, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(domain.uid('v'), tournament.id, name, String(body.address || '').slice(0, 160), domain.nowISO());
    domain.touchTournament(tournament.id);
    return sendJson(res, 201, viewFor(tournament, 'host'));
  }

  m = pathname.match(/^\/api\/host\/venues\/([A-Za-z0-9_-]+)$/);
  if (m && method === 'PATCH') {
    const tournament = domain.requireHost(req);
    const venue = db.prepare('SELECT * FROM venues WHERE id = ? AND tournament_id = ?').get(m[1], tournament.id);
    if (!venue) throw domain.httpError(404, 'Venue not found.');
    const body = await readBody(req);
    const name = body.name !== undefined ? String(body.name || '').trim() : venue.name;
    const address = body.address !== undefined ? String(body.address || '').slice(0, 160) : venue.address;
    if (name.length < 2) throw domain.httpError(400, 'Enter a venue name.');
    db.prepare('UPDATE venues SET name = ?, address = ? WHERE id = ?').run(name, address, venue.id);
    domain.touchTournament(tournament.id);
    return sendJson(res, 200, viewFor(tournament, 'host'));
  }

  if (m && method === 'DELETE') {
    const tournament = domain.requireHost(req);
    const venue = db.prepare('SELECT * FROM venues WHERE id = ? AND tournament_id = ?').get(m[1], tournament.id);
    if (!venue) throw domain.httpError(404, 'Venue not found.');
    db.prepare('DELETE FROM venues WHERE id = ?').run(venue.id);
    db.prepare('UPDATE matches SET venue_id = NULL WHERE venue_id = ?').run(venue.id);
    domain.touchTournament(tournament.id);
    return sendJson(res, 200, viewFor(tournament, 'host'));
  }

  return sendError(res, 404, 'API route not found.');
}

function persistBeforeResponse(res, release) {
  const originalWriteHead = res.writeHead.bind(res);
  const originalEnd = res.end.bind(res);
  let captured = null;
  let ending = false;
  let releasePromise = null;

  const releaseOnce = () => {
    if (!release) return Promise.resolve();
    if (!releasePromise) {
      // Free the lock before the response is flushed. On serverless platforms
      // the instance can be frozen as soon as the response ends, which would
      // otherwise abandon an in-flight lock release and block later writes.
      releasePromise = Promise.resolve()
        .then(() => release())
        .catch((err) => console.error('[storage] Could not release the write lock.', err));
    }
    return releasePromise;
  };

  res.writeHead = function captureHead(status, headers) {
    captured = { status: Number(status) || 200, headers: headers || {} };
    return res;
  };

  res.end = function endAfterPersist(chunk, encoding, callback) {
    if (ending) return originalEnd(chunk, encoding, callback);
    ending = true;
    res.__matchdayEnding = true;
    const head = captured || { status: Number(res.statusCode) || 200, headers: {} };

    if (head.status >= 400) {
      // A rejected request writes no snapshot, so release and answer at once.
      releaseOnce().then(() => {
        originalWriteHead(head.status, head.headers);
        originalEnd(chunk, encoding, callback);
      });
      return res;
    }

    persist().then(
      () => releaseOnce().then(() => {
        originalWriteHead(head.status, head.headers);
        originalEnd(chunk, encoding, callback);
      }),
      (err) => {
        console.error('[storage] Could not save changes.', err);
        releaseOnce().then(() => {
          // Never tell the client a write succeeded when the snapshot did not.
          const body = JSON.stringify({ error: 'Your change could not be saved. Please try again.' });
          originalWriteHead(503, {
            ...SECURITY_HEADERS,
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': Buffer.byteLength(body),
            'Cache-Control': 'no-store'
          });
          originalEnd(body);
        });
      }
    );
    return res;
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/health') {
    return sendJson(res, 200, { ok: true, storage: storageInfo().mode });
  }

  if (url.pathname.startsWith('/api/')) {
    const ip = clientIp(req);
    const traffic = hit(`api:${ip}`, API_WINDOW_MS);
    if (traffic.count > 1200) {
      const retry = Math.max(1, Math.ceil((traffic.resetAt - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retry));
      return sendError(res, 429, 'Too many requests. Please wait a moment and try again.');
    }

    const credentialPath = isCredentialPath(url.pathname);
    if (credentialPath) {
      const retry = authRetryAfter(req);
      if (retry) {
        res.setHeader('Retry-After', String(retry));
        return sendError(res, 429, `Too many failed attempts. Try again in ${Math.ceil(retry / 60)} minute(s).`);
      }
      res.on('finish', () => {
        if (res.statusCode === 401 || res.statusCode === 404) recordAuthFailure(req);
        else if (res.statusCode >= 200 && res.statusCode < 400) clearAuthFailures(req);
      });
    }

    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    try {
      if (mutating) {
        const release = await acquireLock();
        try {
          // Serialise every write: read the newest snapshot, apply the change,
          // upload it, and only then let the next writer in. Force the read so
          // the change is always applied to the newest published snapshot.
          await refresh({ force: true });
          persistBeforeResponse(res, release);
          await handleApi(req, res, url);
          if (!res.writableEnded && !res.headersSent && !res.__matchdayEnding) sendError(res, 404, 'API route not found.');
        } catch (err) {
          // If the response already started, the persist-before-response path
          // owns the lock release; releasing here would let another writer in
          // while the snapshot upload is still in flight.
          if (!res.__matchdayEnding) await release();
          throw err;
        }
      } else {
        // Warm instances may hold an older copy than the newest snapshot.
        try {
          await refresh();
        } catch (err) {
          console.error('[storage] Could not refresh before a read.', err);
        }
        await handleApi(req, res, url);
        if (!res.writableEnded && !res.headersSent) sendError(res, 404, 'API route not found.');
      }
    } catch (err) {
      const status = err.status || 500;
      if (status >= 500) console.error(`[api] ${req.method} ${url.pathname}`, err);
      const readOnly = err && (
        err.code === 'SQLITE_READONLY' ||
        /readonly|read-only|attempt to write a readonly/i.test(String(err.message || ''))
      );
      if (!res.writableEnded && !res.headersSent && !res.__matchdayEnding) {
        if (readOnly) {
          sendError(res, 503, 'This deployment cannot save changes because its storage is read-only. See DEPLOYMENT.md to connect a persistent database.');
        } else {
          sendError(res, status, status >= 500 ? 'Something went wrong on the server.' : err.message);
        }
      }
    }
    return;
  }

  try {
    serveStatic(res, url.pathname);
  } catch (err) {
    console.error('[static]', err);
    if (!res.headersSent) {
      res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
    }
  }
});

(async () => {
  try {
    await ready();
    const hadSeason = Boolean(season.getSeasonBySlug(season.SEASON_SLUG));
    const seeded = seedDemo();
    // Create the Season 01 record during boot rather than on a public GET, so
    // reads never have to write (and survive serverless storage refreshes).
    let seasonCreated = false;
    if (!hadSeason) {
      try {
        season.ensureSeason();
        seasonCreated = true;
      } catch (err) {
        console.error('[season] Could not create the Season 01 record at boot.', err);
      }
    }
    const info = storageInfo();
    // Only write at boot when there is something to migrate. Persisting on
    // every cold start would race another instance and could overwrite a
    // newer snapshot, so migration runs under the same lock as a normal write.
    if (seeded || seasonCreated || info.legacySnapshot || info.migrationNeeded) {
      try {
        const release = await acquireLock();
        try {
          await refresh({ force: true });
          await persist();
        } finally {
          await release();
        }
      } catch (err) {
        // A cold start must still serve traffic; the migration is retried by
        // the next successful write, which also replaces any plaintext copy.
        console.error('[storage] Boot migration could not complete. It will retry on the next write.', err);
      }
    }
    server.listen(PORT, HOST, () => {
      console.log(`\n  Matchday is running`);
      console.log(`  Local:   http://localhost:${PORT}`);
      console.log(`  Storage: ${storageInfo().mode}`);
      if (!process.env.VERCEL && process.env.NODE_ENV !== 'production') {
        console.log(`  Demo host code: DEMO-HOST   |   Public code: DEMO-CUP   |   Team code: LIONS\n`);
      } else {
        console.log('');
      }
    });
  } catch (err) {
    console.error('Matchday could not start.', err);
    process.exitCode = 1;
  }
})();
