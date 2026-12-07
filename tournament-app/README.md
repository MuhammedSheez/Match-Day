# Matchday

A full-stack football tournament HQ. The host creates a tournament, captains register with a public code, submit a squad, and everyone follows fixtures, tables and the bracket with a team code.

Built with a Node.js HTTP server, the built-in `node:sqlite` database, and a hash-routed single-page front end. Local runs need **no npm install**; the Vercel deployment adds `@vercel/blob` only to keep the SQLite snapshot durable across serverless cold starts.

## Requirements

- Node.js **22.5+** with the built-in `node:sqlite` module (tested on Node 26).
- Nothing else for local use.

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

## Deploy

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for the Vercel setup, the Blob-backed persistence model, and the exact commands to update the **existing** `match-day` project (no new project or domain required).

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
├── db.js                  SQLite connection, schema, Vercel Blob snapshots
├── seed.js                demo tournament data
├── DEPLOYMENT.md          Vercel storage and redeploy guide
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
- `POST /api/host/rotate-host-code`

## Notes

- Host codes, team codes and captain phone numbers are never included in public responses. The host's action log is host-only as well.
- New host, team and public codes use six random characters; older four-character codes keep working. Host codes can be rotated from Settings.
- Every kickoff is checked for venue clashes and the tournament's minimum rest. Match length and rest are configurable in Settings and are used by auto-scheduling.
- Destructive actions (redrawing groups, regenerating fixtures or the bracket, resetting the bracket, overwriting a result, deleting a finished match) need an explicit confirmation, and the server rejects them without the acknowledgement flag.
- A team that appears in a knockout match or in a finished/live match cannot be deleted; unplayed group fixtures are removed with it.
- Locally the database uses WAL mode and foreign keys. On Vercel it uses a single-file journal and saves an **AES-256-GCM encrypted** snapshot to Vercel Blob after each write. Use the **Download backup** action in Settings for a JSON snapshot.
- Failed host/team/public code attempts are rate-limited per IP, alongside a general API limit.
- Kickoff times are stored as UTC and displayed in the viewer's local timezone, so a captain in another city sees the correct local kickoff. Schedule matches from the timezone where the tournament is being played.
- On Vercel, writes are serialised with a Blob lock and each writer refreshes the newest snapshot before applying its change. The current snapshot is selected by a cache-busted pointer to an immutable encrypted blob, so stale CDN/list results cannot resurrect old data. See `DEPLOYMENT.md` for the remaining trade-offs and the migration path to a transactional database.

## Credits

Designed and developed by **Muhammed Sheez** · Instagram [@mohd_sheezz](https://www.instagram.com/mohd_sheezz/)

© 2026 Muhammed Sheez. All rights reserved.
