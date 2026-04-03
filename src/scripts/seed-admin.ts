/**
 * seed-admin — Developer CLI tool to create the initial Admin account.
 *
 * Usage:
 *   npm run seed-admin
 *
 * The script prompts for name, username, and password interactively.
 * It writes directly to the SQLite database that Electron uses at runtime.
 *
 * DB path (Linux):  ~/.config/videobooth/videobooth.db
 * DB path (macOS):  ~/Library/Application Support/videobooth/videobooth.db
 * DB path (Windows): %APPDATA%\videobooth\videobooth.db
 *
 * Override with: VIDEOBOOTH_DB_PATH=/path/to/videobooth.db npm run seed-admin
 */

import Database from 'better-sqlite3';
import bcrypt from 'bcrypt';
import * as readline from 'readline';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';

const BCRYPT_COST = 12;

// ---------------------------------------------------------------------------
// Resolve DB path
// ---------------------------------------------------------------------------

function defaultDbPath(): string {
  const platform = process.platform;
  let userDataDir: string;

  if (platform === 'linux') {
    userDataDir = path.join(os.homedir(), '.config', 'videobooth');
  } else if (platform === 'darwin') {
    userDataDir = path.join(os.homedir(), 'Library', 'Application Support', 'videobooth');
  } else {
    // Windows
    userDataDir = path.join(process.env['APPDATA'] ?? os.homedir(), 'videobooth');
  }

  return path.join(userDataDir, 'videobooth.db');
}

const dbPath = process.env['VIDEOBOOTH_DB_PATH'] ?? defaultDbPath();

// ---------------------------------------------------------------------------
// Readline helpers
// ---------------------------------------------------------------------------

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function prompt(question: string): Promise<string> {
  return new Promise((resolve) => rl.question(question, resolve));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log('\nVideoBooth — Seed Admin Account');
  console.log('================================');
  console.log(`Database: ${dbPath}\n`);

  if (!fs.existsSync(dbPath)) {
    console.error(`Error: database not found at ${dbPath}`);
    console.error('Start the app at least once so the database is created, then re-run this script.');
    process.exit(1);
  }

  const db = new Database(dbPath);

  const existingAdmin = db
    .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    .get() as { id: number } | undefined;

  if (existingAdmin) {
    console.log('An Admin account already exists. Existing admins can create additional operators via Settings.');
    const cont = await prompt('Create another Admin anyway? [y/N] ');
    if (cont.trim().toLowerCase() !== 'y') {
      console.log('Aborted.');
      rl.close();
      db.close();
      return;
    }
  }

  const name = (await prompt('Display name: ')).trim();
  if (!name) { console.error('Name cannot be empty.'); process.exit(1); }

  const username = (await prompt('Username: ')).trim();
  if (!username) { console.error('Username cannot be empty.'); process.exit(1); }

  const existing = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get(username) as { id: number } | undefined;

  if (existing) {
    console.error(`Error: username "${username}" is already taken.`);
    process.exit(1);
  }

  const password = (await prompt('Password (will be visible): ')).trim();
  if (password.length < 8) { console.error('Password must be at least 8 characters.'); process.exit(1); }

  rl.close();

  console.log('\nHashing password…');
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO users (name, username, password_hash, role, is_active, created_at, updated_at)
    VALUES (?, ?, ?, 'admin', 1, ?, ?)
  `).run(name, username, passwordHash, now, now);

  db.close();

  console.log(`\nAdmin account created successfully.`);
  console.log(`  Name:     ${name}`);
  console.log(`  Username: ${username}`);
  console.log(`  Role:     admin\n`);
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error('Fatal error:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
