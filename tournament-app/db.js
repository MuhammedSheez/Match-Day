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
// leaked blob URL only ever exposes ciphertext. Writes replace one fixed blob
// atomically, which avoids depending on eventually-consistent listings to find
// the newest copy. The legacy prefix is kept only so an older deployed
// snapshot can be read once and then deleted.
const CURRENT_SNAPSHOT_PATH = 'matchday/secure/current.db.enc';
const SNAPSHOT_PREFIX = 'matchday/secure/db-';
const LEGACY_PREFIX = 'matchday/db-';
const LOCK_PATH = 'matchday/secure/lock';
const KEEP_SNAPSHOTS = 2;
const ENC_MAGIC = Buffer.from('MDDB1', 'utf8');
const LOCK_STALE_MS = 30000;
const LOCK_WAIT_MS = 6000;

let realDb = null;
let latestSnapshotVersion = null;
let readyPromise = null;
let downloadedSnapshot = false;
let legacySnapshotRestored = false;
let usingFallbackSnapshot = false;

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

    CREATE INDEX IF NOT EXISTS idx_teams_tournament ON teams(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_players_team ON players(team_id);
    CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_venues_tournament ON venues(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_activity_tournament ON activity_log(tournament_id, created_at);
  `);

  // Older databases predate scheduling settings; add them in place.
  ensureColumn('tournaments', 'match_minutes', 'INTEGER NOT NULL DEFAULT 90');
  ensureColumn('tournaments', 'rest_minutes', 'INTEGER NOT NULL DEFAULT 30');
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

function snapshotIdOf(pathname) {
  const base = String(pathname || '').slice(String(pathname || '').lastIndexOf('/') + 1);
  const match = /^db-(\d+)-/.exec(base);
  return match ? Number(match[1]) : 0;
}

function sortNewestFirst(blobs) {
  return blobs.slice().sort((a, b) => {
    // Legacy snapshots carried a millisecond timestamp. Sort by that id first
    // because Blob listings can report the same uploadedAt for rapid writes,
    // and fall back to the upload time only when no id is present.
    const byId = snapshotIdOf(b.pathname) - snapshotIdOf(a.pathname);
    if (byId) return byId;
    return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
  });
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

async function fetchSnapshot(entry, options = {}) {
  const pathname = entry.pathname || CURRENT_SNAPSHOT_PATH;
  const { get } = blobSdk();

  // Prefer the authenticated Blob API. Public CDN URLs can serve a stale cached
  // copy even after overwrite, which would roll the database back.
  if (typeof get === 'function') {
    for (const access of ['private', 'public']) {
      try {
        const result = await get(pathname, { access, useCache: false });
        if (result && result.statusCode === 200 && result.stream) {
          const raw = Buffer.from(await new Response(result.stream).arrayBuffer());
          if (!raw.length) throw new Error('Snapshot download was empty.');
          return decryptSnapshot(raw);
        }
      } catch (err) {
        // Try the next access mode / fallback.
        if (options.strict) throw err;
      }
    }
  }

  // Fallback for older SDKs/mocks: fetch the blob URL with an aggressive cache buster.
  const source = entry.downloadUrl || entry.url;
  const url = new URL(source);
  url.searchParams.set('v', options.bust ? `force-${Date.now()}-${Math.random().toString(16).slice(2)}` : (entry.etag || String(Date.now())));
  url.searchParams.set('cache', '0');
  const res = await fetch(url, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } });
  if (!res.ok) throw new Error(`Snapshot download failed with HTTP ${res.status}.`);
  const raw = Buffer.from(await res.arrayBuffer());
  if (!raw.length) throw new Error('Snapshot download was empty.');
  return decryptSnapshot(raw);
}

async function headCurrentSnapshot() {
  const { head, list } = blobSdk();
  try {
    return await head(CURRENT_SNAPSHOT_PATH);
  } catch (err) {
    if (!blobErrorKind(err).missing) {
      // Fall through to a list lookup below; head can fail transiently.
      console.error('[storage] head() missed the current snapshot, trying list().', err);
    }
  }
  try {
    const { blobs } = await list({ prefix: CURRENT_SNAPSHOT_PATH, limit: 5 });
    const match = (blobs || []).find((entry) => entry.pathname === CURRENT_SNAPSHOT_PATH) || (blobs || [])[0] || null;
    if (match) return match;
  } catch (err) {
    console.error('[storage] Could not list the current snapshot.', err);
  }
  // Last resort: broader listing in case the exact-prefix list is inconsistent.
  try {
    const { blobs } = await list({ prefix: 'matchday/secure/', limit: 1000 });
    const match = (blobs || []).find((entry) => entry.pathname === CURRENT_SNAPSHOT_PATH) || null;
    if (match) return match;
  } catch (err) {
    console.error('[storage] Could not list the secure snapshot folder.', err);
  }
  return null;
}

function snapshotVersionOf(entry) {
  return entry.etag || entry.pathname || CURRENT_SNAPSHOT_PATH;
}

function writeDatabaseFile(buffer) {
  ensureDir();
  const tempPath = `${dbPath}.download`;
  fs.writeFileSync(tempPath, buffer);
  fs.renameSync(tempPath, dbPath);
}

async function downloadLatestSnapshot() {
  ensureDir();
  // Prefer the fixed current snapshot: a direct metadata read is strongly
  // consistent, unlike a listing that may not include the newest write yet.
  let entry = await headCurrentSnapshot();
  let legacy = false;
  let fallback = false;
  if (!entry) {
    // One more exact-prefix probe before considering legacy fallbacks.
    entry = await listNewest(CURRENT_SNAPSHOT_PATH);
  }
  if (!entry) {
    const newestLegacy = await listNewest(SNAPSHOT_PREFIX);
    const newestPlain = newestLegacy ? null : await listNewest(LEGACY_PREFIX);
    const candidate = newestLegacy || newestPlain;
    // If the fixed snapshot was ever written, an older rolling/legacy blob is
    // stale and restoring it would silently discard real tournaments.
    // Fail closed so the caller retries instead of rolling back.
    if (candidate) {
      throw new Error('The current database snapshot could not be located, but older snapshots exist. Refusing to restore stale data.');
    }
    return false;
  }

  const { data, encrypted } = await fetchSnapshot(entry);
  writeDatabaseFile(data);
  latestSnapshotVersion = snapshotVersionOf(entry);
  usingFallbackSnapshot = fallback;
  downloadedSnapshot = true;
  if (fallback) console.warn('[storage] Restored a legacy snapshot. It will be folded into the fixed current snapshot.');
  if (legacy || !encrypted) {
    legacySnapshotRestored = true;
    console.warn('[storage] Restored a legacy plaintext snapshot. It will be replaced with an encrypted copy.');
  }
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
 * to the newest published copy instead of a stale local one.
 */
async function refresh(options = {}) {
  if (!REMOTE || !realDb) return false;
  let entry = await headCurrentSnapshot();
  let fallback = false;
  if (!entry) {
    // Some list/head paths can be briefly inconsistent. Before falling back to
    // a legacy snapshot, try listing the exact fixed pathname.
    entry = await listNewest(CURRENT_SNAPSHOT_PATH);
  }
  if (!entry) {
    // Before the first write after upgrading, the fixed snapshot does not exist
    // yet; read the newest legacy snapshot and migrate it on the next write.
    // Never fall back once the fixed snapshot has been established: an older
    // db-* blob would silently roll the database back and lose newer writes.
    if (latestSnapshotVersion && !usingFallbackSnapshot) {
      throw new Error('The current database snapshot could not be found for a safe refresh.');
    }
    entry = await listNewest(SNAPSHOT_PREFIX);
    fallback = Boolean(entry);
  }
  if (!entry) return false;
  const version = snapshotVersionOf(entry);
  // On Vercel, metadata/edge caches can be stale. Always re-download the fixed
  // snapshot (cache-busted) so a warm instance never serves or writes against a
  // rolled-back copy. We still avoid reopening SQLite when bytes are unchanged.
  const force = options.force === true || REMOTE;
  if (!force && version === latestSnapshotVersion) return false;

  const { data } = await fetchSnapshot(entry, { bust: force });
  const current = fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : null;
  if (current && current.equals(data)) {
    latestSnapshotVersion = version;
    usingFallbackSnapshot = fallback;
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
  usingFallbackSnapshot = fallback;
  downloadedSnapshot = true;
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
  const blob = await put(CURRENT_SNAPSHOT_PATH, encrypted, {
    // The payload is encrypted, so a public blob URL only exposes ciphertext.
    // A fixed pathname is replaced atomically, so readers never have to guess
    // which of several snapshots is newest from an eventually-consistent list.
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/octet-stream',
    cacheControlMaxAge: 0
  });
  latestSnapshotVersion = snapshotVersionOf(blob);
  usingFallbackSnapshot = false;

  try {
    const { blobs } = await list({ prefix: SNAPSHOT_PREFIX, limit: 1000 });
    const old = sortNewestFirst(blobs || []).slice(KEEP_SNAPSHOTS);
    await Promise.all(old.map((entry) => del(entry.url).catch((err) => {
      console.error('[storage] Could not delete an old snapshot.', err);
    })));
  } catch (err) {
    console.error('[storage] Could not prune old snapshots.', err);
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
  // deletion is retried on the next boot instead of silently left in place.
  if (!legacyRemaining) legacySnapshotRestored = false;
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
    durable: REMOTE,
    path: REMOTE ? 'Encrypted Vercel Blob snapshot' : dbPath,
    encrypted: REMOTE,
    serializedWrites: REMOTE,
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

