import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { getDb } from './db';
import { logger } from './logger';
import { UserRole, LoginResult, SessionInfo } from '../../shared/types';

const MODULE = 'Auth';

interface Session {
  token: string;
  userId: number;
  name: string;
  username: string;
  role: UserRole;
}

interface DbUser {
  id: number;
  name: string;
  username: string;
  password_hash: string;
  role: UserRole;
  is_active: number;
}

const sessions = new Map<string, Session>();

export async function login(username: string, password: string): Promise<LoginResult> {
  const db = getDb();
  const row = db
    .prepare('SELECT id, name, username, password_hash, role, is_active FROM users WHERE username = ?')
    .get(username) as DbUser | undefined;

  if (!row) {
    logger.warn(MODULE, 'Login attempt for unknown username', { username });
    return { success: false, error: 'Invalid username or password' };
  }

  if (!row.is_active) {
    logger.warn(MODULE, 'Login attempt for deactivated account', { username });
    return { success: false, error: 'Account is deactivated' };
  }

  const match = await bcrypt.compare(password, row.password_hash);
  if (!match) {
    logger.warn(MODULE, 'Login failed — wrong password', { username });
    return { success: false, error: 'Invalid username or password' };
  }

  const token = randomUUID();
  sessions.set(token, { token, userId: row.id, name: row.name, username: row.username, role: row.role });
  logger.success(MODULE, 'Login successful', { username, role: row.role });
  return { success: true, token, name: row.name, username: row.username, role: row.role };
}

export function logout(token: string): void {
  const session = sessions.get(token);
  if (session) {
    sessions.delete(token);
    logger.info(MODULE, 'User logged out', { username: session.username });
  }
}

export function getSession(token: string): SessionInfo | null {
  const session = sessions.get(token);
  if (!session) return null;
  return { userId: session.userId, name: session.name, username: session.username, role: session.role };
}

export function requireSession(token: string): Session {
  const session = sessions.get(token);
  if (!session) throw new Error('Unauthorized: no valid session');
  return session;
}

export function requireRole(token: string, role: UserRole): Session {
  const session = requireSession(token);
  if (session.role !== role) throw new Error(`Forbidden: requires ${role} role`);
  return session;
}
