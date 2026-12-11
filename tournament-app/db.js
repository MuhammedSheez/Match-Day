'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const IS_VERCEL = Boolean(process.env.VERCEL);
const HAS_BLOB = Boolean(process.env.BLOB_STORE_ID) || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const REMOTE = IS_VERCEL && HAS_BLOB && !process.env.DATA_DIR;

const DATA_DIR = process.env.DATA_DIR
  || (IS_VERCEL ? path.join(os.tmpdir(), 'matchday-data') : path.join(__dirname, 'data'));
const dbPath = path.join(DATA_DIR, 'matchday.db');

// Snapshots are encrypted before they leave the process, so even a guessed or
// leaked blob URL only ever exposes ciphertext. Every write creates a brand new
// blob with a unique pathname instead of overwriting an existing one: Vercel
// Blob can take up to 60 seconds to propagate overwrites through its CDN, which
// previously let warm instances read a stale snapshot and save it back over
// newer data. New blobs are visible to list()/get() immediately (Vercel's own
// "treat blobs as immutable" guidance), so readers always fetch the newest copy.
const SNAPSHOT_FOLDER = 'matchday/secure/';
const SNAPSHOT_PREFIX = 'matchday/secure/snap-';
const CURRENT_SNAPSHOT_PATH = 'matchday/secure/current.db.enc'; // legacy mirror
const LEGACY_ROLLING_PREFIX = 'matchday/secure/db-';
const LEGACY_PREFIX = 'matchday/db-';
const LOCK_PATH = 'matchday/secure/lock';
const ENC_MAGIC = Buffer.from('MDDB1', 'utf8');
const KEEP_SNAPSHOTS = 3;
const LOCK_STALE_MS = 30000;
const LOCK_WAIT_MS = 6000;

let realDb = null;
let latestSnapshotVersion = null;
let latestSnapshotPath = null;
let lastCurrentEtag = null;
let lastListAt = 0;
let snapshotWriteCount = 0;
let readyPromise = null;
let downloadedSnapshot = false;
let legacySnapshotRestored = false;
let usingFallbackSnapshot = false;
let legacyPruneDone = false;

const db = new Proxy({}, {
  get(_target, prop) {
    if (!realDb) throw new Error('The database has not been initialised yet.');
    const value = realDb[prop];
    return typeof value === 'function' ? value.bind(realDb) : value;
  }
});

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ensureColumn(table, column, definition) {
  const columns = realDb.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((entry) => entry.name === column)) {
    realDb.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function openDatabase() {
  ensureDir();
  realDb = new DatabaseSync(dbPath);
  if (REMOTE) {
    // A single-file journal is simpler and safer to snapshot than WAL.
    realDb.exec('PRAGMA journal_mode = DELETE;');
  } else {
    realDb.exec('PRAGMA journal_mode = WAL;');
  }
  realDb.exec('PRAGMA foreign_keys = ON;');
  realDb.exec('PRAGMA busy_timeout = 5000;');
  realDb.exec('PRAGMA synchronous = NORMAL;');

  realDb.exec(`
    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'groups_knockout',
      status TEXT NOT NULL DEFAULT 'draft',
      host_code TEXT NOT NULL UNIQUE,
      public_code TEXT NOT NULL UNIQUE,
      group_count INTEGER NOT NULL DEFAULT 2,
      qualifiers_per_group INTEGER NOT NULL DEFAULT 2,
      points_win INTEGER NOT NULL DEFAULT 3,
      points_draw INTEGER NOT NULL DEFAULT 1,
      points_loss INTEGER NOT NULL DEFAULT 0,
      tiebreak_order TEXT NOT NULL DEFAULT 'goal_diff,goals_for,name',
      match_minutes INTEGER NOT NULL DEFAULT 90,
      rest_minutes INTEGER NOT NULL DEFAULT 30,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS venues (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      address TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      captain_name TEXT,
      captain_phone TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      group_name TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      number INTEGER,
      position TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      stage TEXT NOT NULL DEFAULT 'group',
      group_name TEXT,
      round INTEGER,
      bracket_round INTEGER,
      bracket_slot INTEGER,
      team_a_id TEXT,
      team_b_id TEXT,
      score_a INTEGER,
      score_b INTEGER,
      penalty_a INTEGER,
      penalty_b INTEGER,
      status TEXT NOT NULL DEFAULT 'scheduled',
      kickoff TEXT,
      venue_id TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );

    -- Season 01 (additive, future-season capable)
    CREATE TABLE IF NOT EXISTS seasons (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      published INTEGER NOT NULL DEFAULT 0,
      captain_portal_enabled INTEGER NOT NULL DEFAULT 0,
      payments_enabled INTEGER NOT NULL DEFAULT 0,
      applications_open INTEGER NOT NULL DEFAULT 0,
      show_sponsors INTEGER NOT NULL DEFAULT 0,
      show_ads INTEGER NOT NULL DEFAULT 0,
      team_limit INTEGER NOT NULL DEFAULT 16,
      min_players INTEGER NOT NULL DEFAULT 7,
      max_players INTEGER NOT NULL DEFAULT 9,
      application_fee_amount TEXT,
      application_fee_currency TEXT DEFAULT 'SAR',
      registration_window_start TEXT,
      registration_window_end TEXT,
      season_start_date TEXT,
      format_summary TEXT,
      prize_title TEXT DEFAULT 'Champions prize',
      prize_amount TEXT DEFAULT 'SAR 300',
      prize_notes TEXT DEFAULT 'Champions only. Independently funded. No other prize categories unless explicitly announced.',
      prize_confirmed INTEGER NOT NULL DEFAULT 0,
      rules_text TEXT,
      eligibility_text TEXT,
      schedule_notes TEXT,
      sponsors_json TEXT,
      config_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS season_applications (
      id TEXT PRIMARY KEY,
      season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
      reference TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      grade TEXT NOT NULL,
      section TEXT,
      phone TEXT NOT NULL,
      email TEXT,
      guardian_name TEXT,
      guardian_phone TEXT,
      guardian_confirmed INTEGER NOT NULL DEFAULT 0,
      team_name TEXT NOT NULL,
      preferred_role TEXT,
      experience TEXT,
      notes TEXT,
      eligibility_confirmed INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      review_note TEXT,
      captain_code_hash TEXT,
      captain_code_issued_at TEXT,
      captain_code_expires_at TEXT,
      captain_session_hash TEXT,
      captain_session_expires_at TEXT,
      captain_last_login_at TEXT,
      payment_status TEXT NOT NULL DEFAULT 'not_required',
      payment_note TEXT,
      team_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS season_squads (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL UNIQUE REFERENCES season_applications(id) ON DELETE CASCADE,
      season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
      locked INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS season_players (
      id TEXT PRIMARY KEY,
      squad_id TEXT NOT NULL REFERENCES season_squads(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      grade TEXT NOT NULL,
      section TEXT,
      role TEXT,
      position TEXT,
      jersey_number INTEGER,
      is_captain INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS season_announcements (
      id TEXT PRIMARY KEY,
      season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'public',
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS season_audit (
      id TEXT PRIMARY KEY,
      season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_teams_tournament ON teams(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_players_team ON players(team_id);
    CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_venues_tournament ON venues(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_activity_tournament ON activity_log(tournament_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_season_apps_season ON season_applications(season_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_season_apps_status ON season_applications(season_id, status);
    CREATE INDEX IF NOT EXISTS idx_season_apps_session ON season_applications(captain_session_hash);
    CREATE INDEX IF NOT EXISTS idx_season_players_squad ON season_players(squad_id);
    CREATE INDEX IF NOT EXISTS idx_season_announcements_season ON season_announcements(season_id, created_at);
  `);

  // Older databases predate scheduling settings; add them in place.
  ensureColumn('tournaments', 'match_minutes', 'INTEGER NOT NULL DEFAULT 90');
  ensureColumn('tournaments', 'rest_minutes', 'INTEGER NOT NULL DEFAULT 30');
  ensureColumn('tournaments', 'tiebreak_order', "TEXT NOT NULL DEFAULT 'goal_diff,goals_for,name'");

  // Season 01 additive columns (safe on existing DBs)
  ensureColumn('seasons', 'linked_tournament_id', 'TEXT');
  ensureColumn('seasons', 'linked_public_code', 'TEXT');
  ensureColumn('seasons', 'registration_fee_note', "TEXT DEFAULT ''");

  // Player age eligibility uses date of birth; school is optional context.
  // Kept private: only the authenticated host dashboard can read these values.
  ensureColumn('season_applications', 'date_of_birth', 'TEXT');
  ensureColumn('season_applications', 'school', 'TEXT');
  ensureColumn('season_applications', 'nationality', 'TEXT');
  ensureColumn('season_applications', 'residence_city', 'TEXT');
  ensureColumn('season_players', 'date_of_birth', 'TEXT');
  ensureColumn('season_players', 'school', 'TEXT');
  ensureColumn('season_players', 'nationality', 'TEXT');
  ensureColumn('season_players', 'residence_city', 'TEXT');
}

function closeDatabase() {
  if (!realDb) return;
  try { realDb.close(); } catch { /* already closed */ }
  realDb = null;
}

function blobSdk() {
  // Loaded lazily so local runs still work without node_modules.
  return require('@vercel/blob');
}

function snapshotBase(pathname) {
  return String(pathname || '').slice(String(pathname || '').lastIndexOf('/') + 1);
}

function snapshotTimestamp(entry) {
  const base = snapshotBase(entry.pathname);
  const immutable = /^snap-(\d{13,})-/.exec(base);
  if (immutable) return Number(immutable[1]);
  const rolling = /^db-(\d+)-/.exec(base);
  if (rolling) return Number(rolling[1]);
  // Legacy fixed snapshot (current.db.enc) has no timestamp in its name.
  const uploaded = new Date(entry.uploadedAt).getTime();
  return Number.isFinite(uploaded) ? uploaded : 0;
}

function sortNewestFirst(blobs) {
  return blobs.slice().sort((a, b) => {
    // Sort by the timestamp encoded in the pathname first: Blob listings can
    // report identical uploadedAt values for rapid writes, and a pathname
    // timestamp is monotonic per writer.
    const byTime = snapshotTimestamp(b) - snapshotTimestamp(a);
    if (byTime) return byTime;
    return String(b.pathname).localeCompare(String(a.pathname));
  });
}

function isEncryptedSnapshot(entry) {
  const base = snapshotBase(entry && entry.pathname);
  return /^(?:snap-\d+-[a-z0-9]+|current|db-\d+-[a-z0-9]+)\.db\.enc$/i.test(base);
}

function isImmutableSnapshot(entry) {
  const base = snapshotBase(entry && entry.pathname);
  return /^snap-\d+-[a-z0-9]+\.db\.enc$/i.test(base);
}

async function currentEtag() {
  const { head } = blobSdk();
  try {
    const current = await head(CURRENT_SNAPSHOT_PATH);
    return current ? current.etag : null;
  } catch (err) {
    return null;
  }
}

function snapshotSecret() {
  return process.env.SNAPSHOT_SECRET
    || process.env.BLOB_READ_WRITE_TOKEN
    || process.env.VERCEL_OIDC_TOKEN
    || '';
}

function deriveSnapshotKey(salt) {
  const secret = snapshotSecret();
  if (!secret) {
    throw new Error('Snapshot encryption needs SNAPSHOT_SECRET or BLOB_READ_WRITE_TOKEN in the environment.');
  }
  return Buffer.from(crypto.hkdfSync('sha256', secret, salt, 'matchday-snapshot-v1', 32));
}

function encryptSnapshot(buffer) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveSnapshotKey(salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return Buffer.concat([ENC_MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

function decryptSnapshot(buffer) {
  if (!buffer.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC)) {
    return { data: buffer, encrypted: false };
  }
  const saltStart = ENC_MAGIC.length;
  const salt = buffer.subarray(saltStart, saltStart + 16);
  const iv = buffer.subarray(saltStart + 16, saltStart + 28);
  const tag = buffer.subarray(saltStart + 28, saltStart + 44);
  const ciphertext = buffer.subarray(saltStart + 44);
  const key = deriveSnapshotKey(salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const data = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return { data, encrypted: true };
}

async function listNewest(prefix) {
  const { list } = blobSdk();
  const { blobs } = await list({ prefix, limit: 1000 });
  return sortNewestFirst(blobs || [])[0] || null;
}

/**
 * Locate the newest database snapshot. Snapshots are written to unique,
 * immutable pathnames because an overwritten blob can serve its previous
 * content for up to a minute. `list()` exposes new blobs immediately, so the
 * newest immutable snapshot is the source of truth. The legacy fixed-path
 * snapshot and rolling `db-*` blobs are only used before the first immutable
 * write (migration); afterwards they are ignored so an older deployment cannot
 * roll the database back.
 */
async function findLatestSnapshot() {
  const { list, head } = blobSdk();
  try {
    const { blobs } = await list({ prefix: SNAPSHOT_FOLDER, limit: 1000 });
    lastListAt = Date.now();
    const candidates = (blobs || []).filter(isEncryptedSnapshot);
    const immutable = candidates.filter(isImmutableSnapshot);
    if (immutable.length) return sortNewestFirst(immutable)[0];
    if (candidates.length) return sortNewestFirst(candidates)[0];
  } catch (err) {
    console.error('[storage] Could not list database snapshots.', err);
  }
  try {
    return await head(CURRENT_SNAPSHOT_PATH);
  } catch (err) {
    if (!blobErrorKind(err).missing) {
      console.error('[storage] Could not inspect the legacy snapshot.', err);
    }
    return null;
  }
}

function cacheBustedUrl(entry) {
  const source = entry.downloadUrl || entry.url;
  const url = new URL(source);
  // Public blobs are cached by the CDN (minimum one minute) and the public
  // `get()` helper ignores `useCache`. A unique query string guarantees a cache
  // MISS, so even the mutable fixed snapshot is read at its current version.
  // Do not add arbitrary params such as `cache=0`: the Blob CDN rejects unknown
  // query parameters with HTTP 400.
  url.searchParams.set('v', `${entry.etag || ''}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  return url;
}

async function fetchSnapshot(entry, options = {}) {
  let lastError = null;

  // Direct, cache-busted download is the primary path: it works for public
  // stores without authentication and never returns a cached older version.
  try {
    const res = await fetch(cacheBustedUrl(entry), {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' }
    });
    if (!res.ok) throw new Error(`Snapshot download failed with HTTP ${res.status}.`);
    const raw = Buffer.from(await res.arrayBuffer());
    if (!raw.length) throw new Error('Snapshot download was empty.');
    return decryptSnapshot(raw);
  } catch (err) {
    lastError = err;
  }

  // Fallback for older SDKs, private stores or restricted networks.
  const { get } = blobSdk();
  if (typeof get === 'function') {
    for (const access of ['private', 'public']) {
      try {
        const result = await get(entry.pathname || CURRENT_SNAPSHOT_PATH, { access, useCache: false });
        if (result && result.statusCode === 200 && result.stream) {
          const raw = Buffer.from(await new Response(result.stream).arrayBuffer());
          if (!raw.length) throw new Error('Snapshot download was empty.');
          return decryptSnapshot(raw);
        }
      } catch (err) {
        lastError = err;
        if (options.strict) throw err;
      }
    }
  }
  throw lastError || new Error('Snapshot download failed.');
}

function snapshotVersionOf(entry) {
  return `${entry.pathname || CURRENT_SNAPSHOT_PATH}|${entry.etag || ''}`;
}

function writeDatabaseFile(buffer) {
  ensureDir();
  // Unique temp file per write: two concurrent refreshes must never rename
  // each other's bytes over the live database.
  const tempPath = `${dbPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tempPath, buffer);
    fs.renameSync(tempPath, dbPath);
  } catch (err) {
    try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch { /* best effort */ }
    throw err;
  }
}

async function downloadLatestSnapshot() {
  ensureDir();
  const entry = await findLatestSnapshot();
  if (!entry) {
    // Before the first encrypted write there may only be a legacy plaintext
    // snapshot. Restore it once and replace it with an encrypted copy on the
    // next write.
    const newestPlain = await listNewest(LEGACY_PREFIX);
    if (!newestPlain) return false;
    const { data } = await fetchSnapshot(newestPlain);
    writeDatabaseFile(data);
    latestSnapshotVersion = snapshotVersionOf(newestPlain);
    latestSnapshotPath = newestPlain.pathname;
    usingFallbackSnapshot = true;
    legacySnapshotRestored = true;
    downloadedSnapshot = true;
    console.warn('[storage] Restored a legacy plaintext snapshot. It will be replaced with an encrypted copy.');
    return true;
  }

  const { data, encrypted } = await fetchSnapshot(entry);
  writeDatabaseFile(data);
  latestSnapshotVersion = snapshotVersionOf(entry);
  latestSnapshotPath = entry.pathname || CURRENT_SNAPSHOT_PATH;
  usingFallbackSnapshot = !isImmutableSnapshot(entry);
  downloadedSnapshot = true;
  if (!encrypted) legacySnapshotRestored = true;
  if (usingFallbackSnapshot) {
    console.warn('[storage] Restored a legacy snapshot. It will be folded into a new immutable snapshot on the next write.');
  }
  lastCurrentEtag = await currentEtag();
  return true;
}

function initialise() {
  ensureDir();
  if (REMOTE && fs.existsSync(dbPath)) downloadedSnapshot = true;
  openDatabase();
}

if (!REMOTE) initialise();

function ready() {
  if (realDb) return Promise.resolve({ fresh: false, remote: REMOTE });
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    let fresh = true;
    if (REMOTE) {
      let lastError = null;
      // Never fall back to a fresh seed if an existing snapshot cannot be read:
      // that would overwrite real tournaments with demo data.
      for (let attempt = 0; attempt < 3 && !downloadedSnapshot; attempt += 1) {
        try {
          downloadedSnapshot = await downloadLatestSnapshot();
          lastError = null;
        } catch (err) {
          lastError = err;
          console.error(`[storage] Snapshot restore attempt ${attempt + 1} failed.`, err);
        }
      }
      if (lastError) {
        throw new Error(`Could not restore the saved database snapshot: ${lastError.message}`);
      }
      fresh = !downloadedSnapshot;
      if (downloadedSnapshot) console.log('[storage] Restored the database from Vercel Blob.');
    }
    initialise();
    return { fresh, remote: REMOTE };
  })();
  return readyPromise;
}

/**
 * Re-read the newest snapshot. Called before every API request, and with
 * `force` under the cross-instance lock so a writer always applies its change
 * to the newest published snapshot instead of a stale local one.
 *
 * Reads check the mirror's metadata first (a cheap, strongly consistent `head`)
 * and only list the folder when it changes, so normal traffic does not burn a
 * list operation on every request. Writers always force a fresh listing.
 */
async function refresh(options = {}) {
  // Serialise refreshes process-wide. Without this, a reader could swap the
  // database file mid-write and lose committed changes (or corrupt /tmp).
  const run = refreshChain.then(() => refreshUnlocked(options));
  refreshChain = run.then(() => undefined, () => undefined);
  return run;
}

let refreshChain = Promise.resolve();

async function refreshUnlocked(options = {}) {
  if (!REMOTE || !realDb) return false;
  const force = options.force === true;

  if (!force) {
    const etag = await currentEtag();
    const unchanged = etag && lastCurrentEtag && etag === lastCurrentEtag;
    const listIsFresh = lastListAt && (Date.now() - lastListAt) < 15000;
    if (unchanged && listIsFresh) return false;
  }

  const entry = await findLatestSnapshot();
  if (!entry) {
    // Fail closed once a snapshot has been established: restoring a fresh seed
    // or an older fallback would silently discard real data.
    if (latestSnapshotVersion) {
      throw new Error('The newest database snapshot could not be found for a safe refresh.');
    }
    return false;
  }
  const version = snapshotVersionOf(entry);
  const fallback = !isImmutableSnapshot(entry);
  if (!force && version === latestSnapshotVersion) {
    lastCurrentEtag = await currentEtag();
    return false;
  }

  const { data } = await fetchSnapshot(entry);
  const current = fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : null;
  if (current && current.equals(data)) {
    latestSnapshotVersion = version;
    latestSnapshotPath = entry.pathname || CURRENT_SNAPSHOT_PATH;
    usingFallbackSnapshot = fallback;
    lastCurrentEtag = await currentEtag();
    return false;
  }

  closeDatabase();
  try {
    writeDatabaseFile(data);
  } catch (err) {
    openDatabase();
    throw err;
  }
  openDatabase();
  latestSnapshotVersion = version;
  latestSnapshotPath = entry.pathname || CURRENT_SNAPSHOT_PATH;
  usingFallbackSnapshot = fallback;
  downloadedSnapshot = true;
  lastCurrentEtag = await currentEtag();
  console.log('[storage] Refreshed the local database from the newest snapshot.');
  return true;
}

function blobErrorKind(err) {
  const sdk = blobSdk();
  return {
    missing: Boolean(sdk.BlobNotFoundError && err instanceof sdk.BlobNotFoundError),
    precondition: Boolean(sdk.BlobPreconditionFailedError && err instanceof sdk.BlobPreconditionFailedError)
  };
}

async function acquireLock() {
  if (!REMOTE) return async () => {};
  const { put, head, del } = blobSdk();
  const token = crypto.randomBytes(8).toString('hex');
  const body = JSON.stringify({ token, at: new Date().toISOString() });
  const started = Date.now();
  let lastError = null;

  while (Date.now() - started < LOCK_WAIT_MS) {
    let created = null;
    try {
      created = await put(LOCK_PATH, body, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType: 'application/json',
        cacheControlMaxAge: 0
      });
    } catch (err) {
      lastError = err;
      // Another writer holds the lock, or a previous write died mid-flight.
      // Read the authoritative metadata with head(); a stale list() can miss
      // the lock and leave writes blocked forever. The conditional delete makes
      // takeover safe: it only removes the exact blob we just inspected.
      try {
        const lock = await head(LOCK_PATH);
        const age = Date.now() - new Date(lock.uploadedAt).getTime();
        if (age > LOCK_STALE_MS) {
          console.warn(`[storage] Taking over a stale write lock (${Math.round(age / 1000)}s old).`);
          await del(LOCK_PATH, { ifMatch: lock.etag });
          continue;
        }
      } catch (headErr) {
        const { missing } = blobErrorKind(headErr);
        if (missing) continue;
        console.error('[storage] Could not inspect the write lock.', headErr);
      }
      await delay(120 + Math.floor(Math.random() * 180));
      continue;
    }

    let released = false;
    return async () => {
      if (released) return;
      released = true;
      try {
        // Only delete the exact lock blob this request created. If it went
        // stale and another instance took it over, the ETag no longer matches
        // and their lock is deliberately left untouched.
        await del(LOCK_PATH, { ifMatch: created.etag });
      } catch (err) {
        const { missing, precondition } = blobErrorKind(err);
        if (missing || precondition) return;
        console.error('[storage] Could not release the write lock.', err);
      }
    };
  }

  const err = new Error('Another change is being saved right now. Please try again in a moment.');
  err.status = 503;
  if (lastError) err.cause = lastError;
  throw err;
}

async function writeSnapshot() {
  if (!REMOTE || !realDb) return;
  const { put, list, del } = blobSdk();
  try {
    realDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // DELETE journal mode has nothing to checkpoint.
  }
  const buffer = fs.readFileSync(dbPath);
  const encrypted = encryptSnapshot(buffer);

  // Always write a brand-new, immutable pathname. New blobs are readable
  // everywhere immediately, unlike an overwrite which can serve the previous
  // version for up to a minute and previously caused lost updates.
  const pathname = `${SNAPSHOT_PREFIX}${String(Date.now()).padStart(13, '0')}-${crypto.randomBytes(6).toString('hex')}.db.enc`;
  const blob = await put(pathname, encrypted, {
    // The payload is encrypted, so a public blob URL only exposes ciphertext.
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: false,
    contentType: 'application/octet-stream',
    cacheControlMaxAge: 60
  });
  latestSnapshotVersion = snapshotVersionOf(blob);
  latestSnapshotPath = blob.pathname || pathname;
  usingFallbackSnapshot = false;
  snapshotWriteCount += 1;

  // Mirror the newest bytes to the legacy fixed path as a best-effort fallback
  // for an older deployment or an emergency rollback. New readers never trust
  // it once an immutable snapshot exists, so its propagation lag is harmless.
  try {
    const mirror = await put(CURRENT_SNAPSHOT_PATH, encrypted, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/octet-stream',
      cacheControlMaxAge: 60
    });
    lastCurrentEtag = mirror.etag || await currentEtag();
  } catch (err) {
    lastCurrentEtag = null;
    console.error('[storage] Could not update the legacy mirror snapshot.', err);
  }

  // Keep a few recent snapshots for recovery. Pruning runs on every other save
  // (and on each instance's first save) so routine traffic does not spend an
  // extra list+delete on every request.
  if (snapshotWriteCount === 1 || snapshotWriteCount % 2 === 0) {
    try {
      const { blobs } = await list({ prefix: SNAPSHOT_PREFIX, limit: 1000 });
      const old = sortNewestFirst((blobs || []).filter(isImmutableSnapshot)).slice(KEEP_SNAPSHOTS);
      await Promise.all(old.map((entry) => del(entry.url).catch((err) => {
        console.error('[storage] Could not delete an old snapshot.', err);
      })));
    } catch (err) {
      console.error('[storage] Could not prune old snapshots.', err);
    }
  }

  // Legacy rolling/plaintext snapshots only need cleaning once per instance;
  // doing it on every save would burn the limited advanced-operation quota.
  if (!legacyPruneDone) {
    legacyPruneDone = true;
    try {
      const { blobs } = await list({ prefix: LEGACY_ROLLING_PREFIX, limit: 1000 });
      await Promise.all((blobs || []).filter((entry) => entry.pathname !== CURRENT_SNAPSHOT_PATH)
        .map((entry) => del(entry.url).catch((err) => {
          console.error('[storage] Could not delete an old rolling snapshot.', err);
        })));
    } catch (err) {
      console.error('[storage] Could not list rolling snapshots.', err);
    }

    // Remove every legacy plaintext snapshot now that an encrypted copy exists.
    let legacyRemaining = false;
    try {
      const { blobs } = await list({ prefix: LEGACY_PREFIX, limit: 1000 });
      const results = await Promise.all((blobs || []).map((entry) => del(entry.url)
        .then(() => true)
        .catch((err) => {
          console.error('[storage] Could not delete a legacy plaintext snapshot.', err);
          return false;
        })));
      legacyRemaining = results.some((ok) => !ok);
    } catch (err) {
      legacyRemaining = true;
      console.error('[storage] Could not list legacy snapshots.', err);
    }
    // Keep the migration flag until no plaintext copy remains, so a failed
    // deletion is retried by the next instance instead of silently left in place.
    if (!legacyRemaining) legacySnapshotRestored = false;
    else legacyPruneDone = false;
  }
}

let pendingPersist = Promise.resolve();

function persist() {
  if (!REMOTE) return Promise.resolve();
  pendingPersist = pendingPersist.then(writeSnapshot, writeSnapshot);
  return pendingPersist;
}

function storageInfo() {
  // Never expose the snapshot URL: it points at an encrypted blob.
  return {
    mode: REMOTE ? 'vercel-blob' : 'sqlite-file',
    path: REMOTE ? 'Encrypted Vercel Blob snapshot' : dbPath,
    durable: REMOTE,
    encrypted: REMOTE,
    serializedWrites: REMOTE,
    immutableSnapshots: REMOTE,
    cacheBustedReads: REMOTE,
    latestSnapshot: latestSnapshotPath || null,
    legacySnapshot: legacySnapshotRestored,
    migrationNeeded: usingFallbackSnapshot,
    hasSnapshot: Boolean(latestSnapshotVersion || downloadedSnapshot),
    restoredFromSnapshot: downloadedSnapshot
  };
}

function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}

module.exports = {
  db,
  dbPath,
  DATA_DIR,
  transaction,
  ready,
  refresh,
  persist,
  acquireLock,
  storageInfo,
  encryptSnapshot,
  decryptSnapshot,
  REMOTE
};


