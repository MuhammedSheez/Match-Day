'use strict';

const { db, transaction } = require('./db');
const { uid, nowISO } = require('./domain');

function roundRobin(ids) {
  const list = ids.slice();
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

function seedDemo() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM tournaments').get().n;
  if (count > 0) return false;
  // Never mint demo tournaments or guessable demo credentials on a hosted
  // deployment unless explicitly requested. A production database that has
  // intentionally been emptied must stay empty.
  const hosted = process.env.VERCEL || process.env.NODE_ENV === 'production';
  if (hosted && process.env.SEED_DEMO !== '1') return false;

  const now = new Date();
  const iso = (ms) => new Date(ms).toISOString();
  const tournamentId = uid('t');

  const teams = [
    { name: 'Falcons', captain: 'Omar Al-Harbi', group: 'A', players: ['Yousef', 'Karim', 'Sami', 'Rayan', 'Adel'] },
    { name: 'Lions', captain: 'Ali Mansour', group: 'A', players: ['Hassan', 'Ziyad', 'Faisal', 'Nawaf', 'Tariq'] },
    { name: 'Wolves', captain: 'Hassan Nasser', group: 'A', players: ['Majed', 'Anas', 'Bilal', 'Hamza', 'Salem'] },
    { name: 'Eagles', captain: 'Yusuf Kamal', group: 'A', players: ['Ibrahim', 'Amin', 'Murad', 'Qasim', 'Waleed'] },
    { name: 'Sharks', captain: 'Khalid Aziz', group: 'B', players: ['Sultan', 'Rami', 'Jad', 'Nabil', 'Ayoub'] },
    { name: 'Tigers', captain: 'Faisal Omar', group: 'B', players: ['Hadi', 'Musa', 'Tamer', 'Zain', 'Ammar'] },
    { name: 'Hawks', captain: 'Ibrahim Saad', group: 'B', players: ['Kareem', 'Osama', 'Louay', 'Fahad', 'Basil'] },
    { name: 'Panthers', captain: 'Zain Abbas', group: 'B', players: ['Yahya', 'Imran', 'Saif', 'Marwan', 'Nasser'] }
  ];

  const venues = [
    { name: 'North Pitch', address: 'Al Safa Sports Complex, Jeddah' },
    { name: 'Community Ground', address: 'Al Hamra, Jeddah' }
  ];

  transaction(() => {
    db.prepare(`
      INSERT INTO tournaments (id, name, format, status, host_code, public_code, group_count, qualifiers_per_group,
        points_win, points_draw, points_loss, created_at, updated_at)
      VALUES (?, 'Jeddah Summer Cup 2026', 'groups_knockout', 'group_stage', 'DEMO-HOST', 'DEMO-CUP', 2, 2, 3, 1, 0, ?, ?)
    `).run(tournamentId, iso(now.getTime() - 86400000 * 6), nowISO());

    const venueIds = [];
    for (const venue of venues) {
      const id = uid('v');
      venueIds.push(id);
      db.prepare('INSERT INTO venues (id, tournament_id, name, address, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, tournamentId, venue.name, venue.address, nowISO());
    }

    const teamIds = {};
    for (const team of teams) {
      const id = uid('team');
      teamIds[team.name] = id;
      const code = team.name.toUpperCase();
      db.prepare(`
        INSERT INTO teams (id, tournament_id, name, code, captain_name, captain_phone, status, group_name, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)
      `).run(id, tournamentId, team.name, code, team.captain, '+966 50 000 0000', team.group, iso(now.getTime() - 86400000 * 6), nowISO());
      team.players.forEach((player, index) => {
        db.prepare('INSERT INTO players (id, team_id, name, number, position, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(uid('p'), id, player, index + 1, index === 0 ? 'GK' : index < 3 ? 'DF' : 'MF', nowISO());
      });
    }

    const pending = [
      { name: 'Riyadh Rangers', captain: 'Saud Al-Qahtani', code: 'RANGERS' },
      { name: 'Jeddah United', captain: 'Abdullah Noor', code: 'UNITED' }
    ];
    for (const team of pending) {
      db.prepare(`
        INSERT INTO teams (id, tournament_id, name, code, captain_name, captain_phone, status, group_name, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, ?, ?)
      `).run(uid('team'), tournamentId, team.name, team.code, team.captain, '+966 55 000 0000', nowISO(), nowISO());
    }

    const insertMatch = db.prepare(`
      INSERT INTO matches (id, tournament_id, stage, group_name, round, team_a_id, team_b_id, score_a, score_b,
        status, kickoff, venue_id, created_at, updated_at)
      VALUES (?, ?, 'group', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const groups = {
      A: ['Falcons', 'Lions', 'Wolves', 'Eagles'],
      B: ['Sharks', 'Tigers', 'Hawks', 'Panthers']
    };
    const groupNames = Object.keys(groups);
    const roundsByGroup = {};
    let totalRounds = 0;
    for (const group of groupNames) {
      const rounds = roundRobin(groups[group].map((name) => teamIds[name]));
      roundsByGroup[group] = rounds;
      totalRounds = Math.max(totalRounds, rounds.length);
    }

    for (let roundIndex = 0; roundIndex < totalRounds; roundIndex += 1) {
      const finished = roundIndex === 0;
      const kickoff = new Date(now);
      kickoff.setDate(kickoff.getDate() + (finished ? -2 : roundIndex));
      let slot = 0;

      for (const group of groupNames) {
        const pairs = roundsByGroup[group][roundIndex] || [];
        for (const [a, b] of pairs) {
          const hour = 18 + Math.floor(slot / venueIds.length) * 2;
          const matchTime = new Date(kickoff);
          matchTime.setHours(hour, 0, 0, 0);
          const scores = finished
            ? (slot % 2 === 0 ? [3, 1] : [2, 2])
            : [null, null];
          insertMatch.run(
            uid('m'), tournamentId, group, roundIndex + 1, a, b, scores[0], scores[1],
            finished ? 'finished' : 'scheduled', iso(matchTime.getTime()),
            venueIds[slot % venueIds.length], nowISO(), nowISO()
          );
          slot += 1;
        }
      }
    }
  });

  return true;
}

module.exports = { seedDemo };
