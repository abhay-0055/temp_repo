import Database from 'better-sqlite3';
import * as path from 'path';
import { app } from 'electron';

let db: Database.Database;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT    NOT NULL,
  username     TEXT    NOT NULL UNIQUE,
  password_hash TEXT   NOT NULL,
  role         TEXT    NOT NULL CHECK (role IN ('operator', 'admin')),
  is_active    INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  name                  TEXT    NOT NULL,
  slug                  TEXT    NOT NULL UNIQUE,
  logo1_path            TEXT,
  logo2_path            TEXT,
  logo3_path            TEXT,
  logo1_x               INTEGER,
  logo1_y               INTEGER,
  logo1_w               INTEGER,
  logo1_h               INTEGER,
  logo2_x               INTEGER,
  logo2_y               INTEGER,
  logo2_w               INTEGER,
  logo2_h               INTEGER,
  logo3_x               INTEGER,
  logo3_y               INTEGER,
  logo3_w               INTEGER,
  logo3_h               INTEGER,
  music_path            TEXT,
  recording_duration_s  INTEGER NOT NULL DEFAULT 8,
  slow_motion_factor    REAL    NOT NULL DEFAULT 1.0,
  repeat_guest_allowed  INTEGER NOT NULL DEFAULT 1,
  is_active             INTEGER NOT NULL DEFAULT 0,
  video_directory       TEXT,
  created_at            TEXT    NOT NULL,
  updated_at            TEXT    NOT NULL,
  created_by            INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS movements (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  name                TEXT    NOT NULL,
  serial_command      TEXT    NOT NULL,
  preview_asset_path  TEXT,
  description         TEXT,
  duration_s          INTEGER,
  created_at          TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS event_movements (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id      INTEGER NOT NULL REFERENCES events(id),
  movement_id   INTEGER NOT NULL REFERENCES movements(id),
  display_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS guest_sessions (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  guest_name           TEXT    NOT NULL,
  guest_phone          TEXT    NOT NULL,
  event_id             INTEGER NOT NULL REFERENCES events(id),
  movement_id          INTEGER NOT NULL REFERENCES movements(id),
  timestamp            TEXT    NOT NULL,
  video_path           TEXT    NOT NULL,
  delivery_status      TEXT    NOT NULL DEFAULT 'success',
  whatsapp_message_id  TEXT,
  operator_id          INTEGER REFERENCES users(id),
  created_at           TEXT    NOT NULL,
  updated_at           TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS whatsapp_config (
  id                      INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  access_token_enc        TEXT,
  phone_number_id         TEXT,
  webhook_verify_token_enc TEXT,
  ngrok_auth_token_enc    TEXT,
  ngrok_static_domain     TEXT,
  updated_at              TEXT    NOT NULL,
  updated_by              INTEGER REFERENCES users(id)
);

-- Seed the whatsapp_config single row if it doesn't exist
INSERT OR IGNORE INTO whatsapp_config (id, updated_at)
VALUES (1, datetime('now'));

CREATE TABLE IF NOT EXISTS assets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT    NOT NULL CHECK (type IN ('logo', 'music')),
  filename    TEXT    NOT NULL,
  stored_name TEXT    NOT NULL UNIQUE,
  created_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS esp32_config (
  id         INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  port_path  TEXT    NOT NULL DEFAULT '',
  baud_rate  INTEGER NOT NULL DEFAULT 115200,
  updated_at TEXT    NOT NULL
);

-- Seed the esp32_config single row if it doesn't exist
INSERT OR IGNORE INTO esp32_config (id, updated_at)
VALUES (1, datetime('now'));
`;

export function initDb(): Database.Database {
  const dbPath = path.join(app.getPath('userData'), 'videobooth.db');
  db = new Database(dbPath);
  db.exec(SCHEMA);

  return db;
}

export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialised — call initDb() first');
  return db;
}
