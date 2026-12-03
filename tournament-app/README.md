# Matchday

A full-stack football tournament HQ. The host creates a tournament, captains register with a public code, submit a squad, and everyone follows fixtures, tables and the bracket with a team code.

Built with **zero npm dependencies**: a Node.js HTTP server, the built-in `node:sqlite` database, and a hash-routed single-page front end.

## Requirements

- Node.js **22.5+** with the built-in `node:sqlite` module (tested on Node 26).
- Nothing else. No `npm install` step.

## Run it

The easiest way on Windows: open the `tournament-app` folder and double-click **`Start Matchday.bat`**. It starts the server and opens <http://localhost:3000> in your browser.

Or run it manually:

```powershell
cd "C:\Users\TNS MEA\Documents\tournament-app"
node server.js
```

Then open <http://localhost:3000>.

Use `PORT` and `HOST` environment variables to change the listener:

```powershell
$env:PORT = 8080
node server.js
```

The SQLite database is created automatically at `data/matchday.db`. The demo tournament is seeded only when the database has no tournaments.

## Demo codes

| What | Code |
| --- | --- |
| Host dashboard | `DEMO-HOST` |
| Public tournament page | `DEMO-CUP` |
| Team / captain view | `LIONS` |
| More demo teams | `FALCONS`, `SHARKS`, `EAGLES`, `TIGERS`, `WOLVES`, `HAWKS`, `PANTHERS` |
| Pending demo team | `RANGERS` |

The landing page has one-click buttons for the host, captain and public demo views.

## How it works

1. **Host creates a tournament.** Pick `Groups + knockout` or `Knockout only`. Save the private host code that is shown once.
2. **Captains join.** Share the public code or the invite link. A captain enters a team name and optional squad, then gets a unique team code.
3. **Host approves teams.** Add teams manually too. Rejected or pending teams never appear publicly.
4. **Draw groups and generate fixtures.** Approved teams are shuffled into balanced groups, then a full round-robin is created per group.
5. **Add venues and schedule.** Use auto-schedule to fill kickoff slots across the selected pitches.
6. **Enter scores.** Group tables recalculate instantly. The knockout bracket is seeded from the qualifiers and winners advance automatically. Tied knockout matches need a penalty score.
7. **Everyone follows along.** The public page shows fixtures, standings and the bracket. Each captain sees only their own next match, schedule, group table, squad and the bracket.

## Project layout

```
tournament-app/
├── server.js              HTTP server, JSON API, static files
├── domain.js              tournament logic, standings, draw, fixtures, bracket
├── db.js                  SQLite connection, schema, transactions
├── seed.js                demo tournament data
├── data/matchday.db       created on first run
└── public/
    ├── index.html         SPA shell
    ├── styles.css         design system and responsive layout
    ├── favicon.svg
    └── js/
        ├── core.js        shared state, API client, UI components
        ├── landing.js     marketing home and entry forms
        ├── host.js        host shell and overview
        ├── host-sections.js teams, groups, matches, bracket, settings
        ├── modals.js      editors and confirmations
        ├── actions.js     action handlers and form submissions
        ├── team.js        captain dashboard and team login
        ├── public.js      public tournament page
        └── app.js         hash router and event wiring
```

## API overview

Public:

- `POST /api/tournaments` — create a tournament
- `GET /api/tournaments/:publicCode` — public tournament view
- `POST /api/teams/join` — register a team with the public code
- `GET /api/team/:code` — captain view by team code
- `PATCH /api/team/:code` — update captain contact details
- `PUT /api/team/:code/squad` — replace the submitted squad

Host (send `x-host-code`):

- `GET | PATCH | DELETE /api/host/tournament`
- `GET /api/host/export` — full JSON backup
- `POST /api/host/teams`, `PATCH | DELETE /api/host/teams/:id`
- `POST /api/host/draw-groups`
- `POST /api/host/group-fixtures`
- `POST /api/host/knockout`, `POST /api/host/knockout/reset`
- `POST /api/host/matches`, `PATCH | DELETE /api/host/matches/:id`
- `POST /api/host/auto-schedule`
- `POST /api/host/venues`, `PATCH | DELETE /api/host/venues/:id`

## Notes

- Host codes, team codes and captain phone numbers are never included in public responses.
- The database uses WAL mode and foreign keys. Use the **Download backup** action in Settings for a JSON snapshot.
- Kickoff times are stored as UTC and displayed in the viewer's local timezone, so a captain in another city sees the correct local kickoff. Schedule matches from the timezone where the tournament is being played.
- This is an MVP meant to run locally or on a small trusted network. Put it behind HTTPS and a reverse proxy before exposing it to the internet.

## Credits

Designed and developed by **Muhammed Sheez** · Instagram [@mohd_sheezz](https://www.instagram.com/mohd_sheezz/)

© 2026 Muhammed Sheez. All rights reserved.
