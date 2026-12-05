'use strict';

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
const SNAPSHOT_PREFIX = 'matchday/db-';
const KEEP_SNAPSHOTS = 2;

let realDb = null;
let latestSnapshotUrl = null;
let readyPromise = null;
let downloadedSnapshot = false;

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

    CREATE INDEX IF NOT EXISTS idx_teams_tournament ON teams(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_players_team ON players(team_id);
    CREATE INDEX IF NOT EXISTS idx_matches_tournament ON matches(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_venues_tournament ON venues(tournament_id);
  `);
}

function blobSdk() {
  // Loaded lazily so local runs still work without node_modules.
  return require('@vercel/blob');
}

function sortNewestFirst(blobs) {
  return blobs.slice().sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
}

async function downloadLatestSnapshot() {
  ensureDir();
  const { list } = blobSdk();
  const { blobs } = await list({ prefix: SNAPSHOT_PREFIX, limit: 1000 });
  if (!blobs || !blobs.length) return false;
  const latest = sortNewestFirst(blobs)[0];
  const res = await fetch(latest.url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Snapshot download failed with HTTP ${res.status}.`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error('Snapshot download was empty.');
  const tempPath = `${dbPath}.download`;
  fs.writeFileSync(tempPath, buffer);
  fs.renameSync(tempPath, dbPath);
  latestSnapshotUrl = latest.url;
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

async function writeSnapshot() {
  if (!REMOTE || !realDb) return;
  const { put, list, del } = blobSdk();
  try {
    realDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // DELETE journal mode has nothing to checkpoint.
  }
  const buffer = fs.readFileSync(dbPath);
  const pathname = `${SNAPSHOT_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`;
  const blob = await put(pathname, buffer, {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/x-sqlite3',
    cacheControlMaxAge: 60
  });
  latestSnapshotUrl = blob.url;

  try {
    const { blobs } = await list({ prefix: SNAPSHOT_PREFIX, limit: 1000 });
    const old = sortNewestFirst(blobs).slice(KEEP_SNAPSHOTS);
    await Promise.all(old.map((entry) => del(entry.url).catch((err) => {
      console.error('[storage] Could not delete an old snapshot.', err);
    })));
  } catch (err) {
    console.error('[storage] Could not prune old snapshots.', err);
  }
}

let pendingPersist = Promise.resolve();

function persist() {
  if (!REMOTE) return Promise.resolve();
  pendingPersist = pendingPersist.then(writeSnapshot, writeSnapshot);
  return pendingPersist;
}

function storageInfo() {
  // Never expose the snapshot URL: it is a public blob that contains host codes.
  return {
    mode: REMOTE ? 'vercel-blob' : 'sqlite-file',
    durable: REMOTE,
    path: REMOTE ? 'Vercel Blob snapshot' : dbPath,
    hasSnapshot: Boolean(latestSnapshotUrl),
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
  persist,
  storageInfo,
  REMOTE
};
