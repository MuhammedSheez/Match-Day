# Deploying Matchday to the existing Vercel project

The live site is **<https://match-day-mu.vercel.app>**. It belongs to the existing Vercel project **`match-day`** (scope `sheez1`) and the GitHub repo **`MuhammedSheez/Match-Day`**. You do **not** need a new project, a new name, or a new domain.

## Why writes used to fail

Vercel Functions run on an ephemeral filesystem. Only `/tmp` is writable, and it is wiped when the instance goes cold. The old code opened `data/matchday.db` directly, so every write hit a read-only path and returned `500`.

Matchday now does this on Vercel:

1. On a cold start it loads the newest SQLite snapshot from **Vercel Blob** into `/tmp/matchday-data/matchday.db`.
2. It runs the normal synchronous SQLite code against that local file.
3. After a successful write it saves a fresh snapshot back to Blob and keeps the two newest copies.

If an existing snapshot cannot be read, the app retries and then refuses to start rather than re-seeding the demo over real tournaments. A brand-new store (no snapshots) is seeded once.

Locally nothing changed: the app uses `data/matchday.db` directly and needs no npm install.

## What is already configured

- Blob store: **`matchday-storage`** (public access), connected to the `match-day` project.
- Project environment variables: `BLOB_STORE_ID`, `BLOB_READ_WRITE_TOKEN`, `BLOB_WEBHOOK_PUBLIC_KEY`.
- `@vercel/blob` is listed in `package.json`.
- The app detects `VERCEL=1` automatically and switches storage modes.

## Redeploy the existing project

### Option A — GitHub (recommended, no CLI)

The Vercel project is connected to `MuhammedSheez/Match-Day`. Any commit to `main` under `tournament-app/` triggers a production deployment.

1. Commit the changed files to `main` (the GitHub web upload flow is enough).
2. Open <https://vercel.com/sheez1/match-day> and wait for the new deployment to become **Ready**.
3. Open <https://match-day-mu.vercel.app/health>. It should include:

   ```json
   {"ok":true,"storage":{"mode":"vercel-blob","durable":true}}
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

## If `/health` says `sqlite-file` or `durable:false`

The Blob store is not connected to the running environment. In the Vercel dashboard:

1. Open **match-day → Storage → matchday-storage → Projects**.
2. Connect or update the project for **Production** and **Preview**.
3. Make sure `BLOB_STORE_ID` and `BLOB_READ_WRITE_TOKEN` exist under **Settings → Environment Variables**.
4. Redeploy so the function receives the variables.

Until that is done the app still reads and serves data, but writes only last for the life of one warm instance.

## Trade-off and upgrade path

The Blob snapshot model is deliberately simple: two serverless instances that write at the same instant can overwrite each other (last write wins). For one class, office, or community tournament this is a good fit and costs nothing extra.

If you later need strict multi-writer consistency, move the data layer to a transactional hosted database (Vercel Postgres/Neon, Turso, or Supabase) and replace the `db` adapter in `db.js`. The rest of the app talks to a small SQL surface (`prepare`, `get`, `all`, `run`, `exec`, `transaction`), so the UI and tournament logic do not need to change.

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
