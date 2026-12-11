# Deploying Matchday to the existing Vercel project

The live site is **<https://match-day-mu.vercel.app>**. It belongs to the existing Vercel project **`match-day`** (scope `sheez1`) and the GitHub repo **`MuhammedSheez/Match-Day`**. You do **not** need a new project, a new name, or a new domain.

## Why writes used to fail

Vercel Functions run on an ephemeral filesystem. Only `/tmp` is writable, and it is wiped when the instance goes cold. The old code opened `data/matchday.db` directly, so every write hit a read-only path and returned `500`.

Matchday now does this on Vercel:

1. On a cold start it lists `matchday/secure/` and reads the newest encrypted **immutable** snapshot (a unique path such as `matchday/secure/snap-<timestamp>-<random>.db.enc`) from **Vercel Blob**, cache-busted, then loads it into `/tmp/matchday-data/matchday.db`.
2. It runs the normal synchronous SQLite code against that local file.
3. After a successful write it uploads a brand-new encrypted snapshot at a unique pathname. Overwriting the same path can serve the previous version for up to a minute, so snapshots are never overwritten. The newest three are kept; older `db-*.db.enc` and plaintext snapshots are read only for migration and then pruned. A best-effort copy is also mirrored to the legacy fixed path `matchday/secure/current.db.enc` so an emergency rollback to the previous deployment still sees recent data.

Two extra safeguards keep that safe:

- **Snapshots are encrypted before upload.** Every snapshot is sealed with AES-256-GCM, using a key derived from the dedicated `SNAPSHOT_SECRET`. A guessed or leaked blob URL only ever exposes ciphertext. Legacy plaintext snapshots are read once, replaced with an encrypted copy, and then deleted.
- **Writes are serialised across instances.** A Blob-backed lock plus a refresh-before-write means a writer re-reads the newest snapshot under the lock before changing it. Reads fetch a unique, immutable snapshot path with a cache-busting query string, so stale CDN copies cannot roll the database back. If a snapshot is known to exist but cannot be read, the app fails closed instead of re-seeding the demo over real tournaments. The lock is released with an ETag-conditional delete before the response is sent, so a freeze after the response cannot leave it behind; a crashed writer's lock expires after 30 seconds and is taken over with a conditional delete that cannot remove a newer owner's lock.

If an existing snapshot cannot be read, the app retries and then refuses to start rather than re-seeding the demo over real tournaments. A brand-new store (no snapshots) is seeded once.

Locally nothing changed: the app uses `data/matchday.db` directly and needs no npm install.

## What is already configured

- Blob store: **`matchday-storage`** (public access), connected to the `match-day` project.
- Project environment variables: `BLOB_STORE_ID`, `BLOB_READ_WRITE_TOKEN`, `BLOB_WEBHOOK_PUBLIC_KEY`.
- `@vercel/blob` is listed in `package.json`.
- The app detects `VERCEL=1` automatically and switches storage modes.

Set `SNAPSHOT_SECRET` in **Settings → Environment Variables** to a long random value and redeploy. Keep it stable: it is the key that decrypts existing snapshots. Until that dedicated secret is configured, the app can use the Blob deployment token for backwards compatibility; rotating that token can then make old snapshots unreadable.

Set `SEASON_HOST_CODE_HASH` to the SHA-256 hash of the private Season 01 host code, and set `SEASON_ADMIN_KEY` to a separate long random emergency key. Do not commit either secret or the raw host code. Production demo data seeding is disabled unless `SEED_DEMO=1` is explicitly set.

## Security model

| Risk | Mitigation in this app |
| --- | --- |
| Public blob backup leaking credentials and captain phone numbers | Snapshots are AES-256-GCM encrypted; the old plaintext `matchday/db-*` blobs are deleted as soon as an encrypted copy exists. |
| Guessing or brute-forcing a host/team/public code | New codes use six random characters from a 32-symbol alphabet. Failed credential attempts are blocked per IP (12 failures in 10 minutes), and total API traffic is capped per IP. |
| Two instances overwriting each other's changes | A Blob lock serialises writes and each writer refreshes the encrypted snapshot before applying its change. |
| Losing finished results by redrawing or resetting | The server refuses destructive actions unless the client explicitly acknowledges that results will be lost. |
| Deleting a team and leaving broken fixtures | A team that appears in a knockout match or a finished/live match cannot be deleted; unplayed group fixtures are removed with it. |
| Presenting an incomplete tournament as finished | A tournament can only be marked `completed` once the final has a winner; finishing the final does it automatically. |
| Overlapping matches and exhausted teams | Every kickoff is checked for venue clashes and the configured minimum rest; auto-scheduling skips knockout rounds whose teams are not decided yet. |
| No audit trail | Host actions (results, draws, deletions, settings, code rotation) are recorded in `activity_log` and shown in the host Settings tab. |
| Losing the host code | The host can rotate the code from Settings; the old code stops working immediately and the rotation is logged. |

### Honest limits

- This is still code-based access, not accounts with passwords, email recovery, or 2FA. The rate limiter is in-process, so on several warm serverless instances each has its own counters. It stops casual hammering, not a distributed attacker.
- Snapshots remain `public` blobs for delivery simplicity; confidentiality comes from encryption. The key lives in the deployment environment.
- The data layer is a single SQLite file. It is comfortably enough for one class, office, or community tournament, but it is not a multi-tenant SaaS database.

## Redeploy the existing project

### Option A — GitHub (recommended, no CLI)

The Vercel project is connected to `MuhammedSheez/Match-Day`. Any commit to `main` under `tournament-app/` triggers a production deployment.

1. Commit the changed files to `main` (the GitHub web upload flow is enough).
2. Open <https://vercel.com/sheez1/match-day> and wait for the new deployment to become **Ready**.
3. Open <https://match-day-mu.vercel.app/health>. It should include:

   ```json
   {"ok":true,"storage":{"mode":"vercel-blob","durable":true,"encrypted":true,"serializedWrites":true}}
   ```

4. Create a throwaway tournament, refresh, and confirm it is still there. Delete it afterwards.

### Option B — Vercel CLI, without creating a new project

```powershell
cd "C:\Users\TNS MEA\Documents\tournament-app"
npm install -g vercel
vercel login
vercel link
```

When `vercel link` asks:

- **Set up and deploy?** `N`
- **Which scope?** `sheez1`
- **Link to existing project?** `Y`
- **What is the name of your existing project?** `match-day`

Then deploy:

```powershell
vercel --prod
```

That updates `match-day` and `match-day-mu.vercel.app`. It does not create a second project.

If you prefer not to link interactively, the equivalent commands are:

```powershell
vercel link --yes --project match-day --scope sheez1
vercel --prod
```

## Project settings that must stay

| Setting | Value |
| --- | --- |
| Root Directory | `tournament-app` |
| Framework Preset | Other / Node.js |
| Node.js Version | 26.x |
| Build Command | default |
| Output Directory | default |
| Install Command | default (`npm install`) |

The app serves its own static files from `public/`, so there is no separate output directory.

## Season 01 homepage invitation

The landing page takeover loads four static files from `public/assets/` and reads live status from `GET /api/season`. Change its headline, tagline, provisional note, or visibility in **Host dashboard → Season 01 → Homepage invitation**; no redeploy is needed. Keep **Applications open** unticked until the event and security arrangements are verified.

## If `/health` says `sqlite-file` or `durable:false`

The Blob store is not connected to the running environment. In the Vercel dashboard:

1. Open **match-day → Storage → matchday-storage → Projects**.
2. Connect or update the project for **Production** and **Preview**.
3. Make sure `BLOB_STORE_ID` and `BLOB_READ_WRITE_TOKEN` exist under **Settings → Environment Variables**.
4. Redeploy so the function receives the variables.

Until that is done the app still reads and serves data, but writes only last for the life of one warm instance.

## Trade-off and upgrade path

The Blob snapshot model is deliberately simple. Writes are serialised with a Blob lock and refreshed before they are applied, so two instances no longer blindly overwrite each other; the remaining cost is one snapshot upload and one lock round-trip per write, and a write waits for the previous writer to finish. For one class, office, or community tournament this is a good fit and costs nothing extra.

If you later need many concurrent writers, per-row locking, or a managed admin console, move the data layer to a transactional hosted database (Vercel Postgres/Neon, Turso, or Supabase) and replace the `db` adapter in `db.js`. The rest of the app talks to a small SQL surface (`prepare`, `get`, `all`, `run`, `exec`, `transaction`), so the UI and tournament logic do not need to change.

## Local development

```powershell
cd "C:\Users\TNS MEA\Documents\tournament-app"
node server.js
```

Open <http://localhost:3000>. Local storage is always `data/matchday.db`.

To run the deployed storage path locally, pull the Blob variables and point `DATA_DIR` at a temp folder:

```powershell
vercel env pull .env.local
$env:DATA_DIR = "$env:TEMP\matchday-remote-test"
node server.js
```

`DATA_DIR` deliberately forces local-file mode; omit it on Vercel.
