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
- Every kickoff is checked for venue clashes and the tournament's minimum rest. Match length and rest are configurable in Settings and are used by auto-scheduling. Group ties are broken by a configurable order (goal difference first, goals scored first, or most wins first) after points.
- Destructive actions (redrawing groups, regenerating fixtures or the bracket, resetting the bracket, overwriting a result, deleting a finished match) need an explicit confirmation, and the server rejects them without the acknowledgement flag.
- A team that appears in a knockout match or in a finished/live match cannot be deleted; unplayed group fixtures are removed with it.
- Locally the database uses WAL mode and foreign keys. On Vercel it uses a single-file journal and saves an **AES-256-GCM encrypted** snapshot to Vercel Blob after each write. Use the **Download backup** action in Settings for a JSON snapshot.
- Failed host/team/public code attempts are rate-limited per IP, alongside a general API limit.
- Kickoff times are stored as UTC and displayed in the viewer's local timezone, so a captain in another city sees the correct local kickoff. Schedule matches from the timezone where the tournament is being played.
- On Vercel, writes are serialised with a Blob lock and each writer refreshes the newest snapshot before applying its change. Snapshots are stored AES-256-GCM encrypted at unique, immutable paths (`matchday/secure/snap-*.db.enc`) because overwriting a blob can serve the previous version for up to a minute; the newest three are kept and the legacy fixed path is only mirrored for rollback. See `DEPLOYMENT.md` for the remaining trade-offs and the migration path to a transactional database.

## Matchday Cup — Season 01

Season 01 is built into the same app as an additive, non-destructive layer. It does not change the existing tournaments, demo data or host/captain flows.

- **Public portal** — `#/season/season-01` shows only published information: status, eligibility, rules, format, confirmed SAR 300 Champions' Cash Prize, announcements and a link to the linked tournament's fixtures. Venue, dates, registration fees and physical prizes are marked “To be announced” until confirmed.
- **Captain application** — `#/season/season-01/apply`. Open to any Indian football player residing in Jeddah aged 16 or under on the tournament date, any school; guardian consent, duplicate protection by team/phone, no payment collected. Date of birth and optional school are stored privately for eligibility checks.
- **Captain portal** — `#/season/season-01/captain`. Approved captains sign in with their reference (`S01-XXXX-XXXX`) and a private access code (`CAP-XXXX-XXXX`), with a show/hide control on the code field. Codes are stored as SHA-256 hashes, expire after 30 days, can be revoked, and sessions are team-scoped and expire after 14 days.
- **Squad rules** — 7–9 players including the captain, every player 16 or under on the tournament date, mixed-school teams allowed, unique jersey numbers, editable until an admin locks the squad. Player data is never public and no player accounts are created.
- **Admin tab** — open the Season 01 tab inside a host dashboard. Admin actions are server-enforced and require a valid host session (`x-host-code`).
- **Homepage invitation** — the landing page opens with a cinematic Season 01 takeover under the hero. It uses the supplied Season 01 logo, trophy, key-art and stadium artwork, reflects the live season status and registration availability, and can be reworded or switched off from the admin tab without a code change.

### Season 01 admin — the 12 core tasks

1. **Open the admin tab** — sign in to a host dashboard, then choose **Season 01** in the left navigation.
2. **Publish the portal** — under Season controls set status to `open` and tick **Season published**.
3. **Open applications** — tick **Applications open** and save. The public Apply buttons appear automatically.
4. **Review applications** — the Applications list shows captain, age/date of birth, school, guardian and status. Use **Export CSV** for a spreadsheet.
5. **Approve or waitlist captains** - use **Approve**, **Waitlist**, **Reject** or **Needs correction**. Approval is blocked at the team limit (16 by default); move extra captains to the waitlist.
6. **Issue a captain access code** — after approval, press **Issue captain code** and send the shown reference + code privately to the captain. It is displayed once; only its hash is stored.
7. **Revoke or reset access** — press **Revoke code** to invalidate the code and sign the captain out; issue a new code afterwards.
8. **Lock squads before kickoff** — after checking a squad, press **Lock squad**. Captains can no longer edit it until you unlock it.
9. **Track payments manually** — set the payment dropdown to `not_required`, `pending_confirmation`, `confirmed`, `waived` or `rejected`. No gateway, card or bank data is collected.
10. **Edit tournament information and the homepage invitation** — update prize, rules, eligibility, registration window, season start, schedule notes and format. The **Homepage invitation** panel controls the cinematic landing-page section: show/hide it, edit the headline, tagline and provisional note. Save; the public page and the homepage both reflect published values and live status. Registrations stay closed until you tick **Applications open**.
11. **Link the tournament and publish announcements** — enter the public code of the existing tournament (for example `CUP-XXXX`) to show fixtures/results; post **Public**, **Captains only** or **Both** announcements.
12. **Monitor and export** — the Analytics panel shows aggregate counts only (teams, pending, waitlist, players, submitted/locked squads). Use **Export CSV** for applications. Ads stay off by default and are contextual only.

### Season 01 API

- `GET /api/season` — public season view.
- `POST /api/season/apply` — captain application (rate-limited).
- `GET /api/season/admin` — admin view (host code required).
- `PATCH /api/season/admin/settings` — season controls/info/prize/link (`x-host-code`).
- `POST /api/season/admin/applications/:id/status` — `approved`, `waitlist`, `rejected`, `needs_correction`, etc.
- `POST /api/season/admin/applications/:id/issue-code` — issue a captain code (returned once).
- `POST /api/season/admin/applications/:id/revoke-code` — revoke code/session.
- `POST /api/season/admin/applications/:id/squad-lock` — lock/unlock a squad.
- `POST /api/season/admin/applications/:id/payment` — set payment status.
- `POST /api/season/admin/announcement`, `DELETE /api/season/admin/announcement/:id`.
- `GET /api/season/admin/analytics`, `GET /api/season/admin/export` (CSV).
- `POST /api/season/captain/login`, `GET /api/season/captain/me`, `PUT /api/season/captain/squad`, `POST /api/season/captain/logout` (`x-captain-session`).

## Credits

Designed and developed by **Muhammed Sheez** · Instagram [@mohd_sheezz](https://www.instagram.com/mohd_sheezz/)

Official Matchday Instagram: [@matchday_game](https://www.instagram.com/matchday_game/)

© 2026 Muhammed Sheez. All rights reserved.
