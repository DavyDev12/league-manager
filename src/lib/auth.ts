import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDb, type User, type UserRole, type UserStatus, logAudit } from './db';

const JWT_SECRET = process.env.JWT_SECRET || 'league-manager-secret-change-in-production';
const SALT_ROUNDS = 12;

export type JwtPayload = {
  userId: number;
  email: string;
  role: UserRole;
  name: string;
};

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateToken(user: User): string {
  const payload: JwtPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }
}

export function getUserFromToken(token: string): User | null {
  const payload = verifyToken(token);
  if (!payload) return null;

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ? AND status = ?').get(payload.userId, 'active') as User | undefined;
  return user || null;
}

// Create user - only callable by superadmin or admin_liga with proper authorization
export function createUser(
  email: string,
  password: string,
  name: string,
  role: UserRole,
  createdBy: number
): User {
  const db = getDb();
  const hash = bcrypt.hashSync(password, SALT_ROUNDS);

  const stmt = db.prepare(
    'INSERT INTO users (email, password_hash, name, role, status) VALUES (?, ?, ?, ?, ?)'
  );
  const result = stmt.run(email.toLowerCase().trim(), hash, name.trim(), role, 'active');

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid) as User;

  logAudit(createdBy, 'CREATE_USER', 'user', user.id, `Created ${role}: ${email}`);

  return user;
}

export function findUserByEmail(email: string): User | undefined {
  const db = getDb();
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim()) as User | undefined;
}

export function findUserById(id: number): User | undefined {
  const db = getDb();
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
}

export function listUsers(role?: UserRole): User[] {
  const db = getDb();
  if (role) {
    return db.prepare('SELECT * FROM users WHERE role = ? ORDER BY name').all(role) as User[];
  }
  return db.prepare('SELECT * FROM users ORDER BY name').all() as User[];
}

export function updateUserStatus(userId: number, status: UserStatus, updatedBy: number): boolean {
  const db = getDb();
  const result = db.prepare('UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, userId);

  if (result.changes > 0) {
    logAudit(updatedBy, 'UPDATE_USER_STATUS', 'user', userId, `Status changed to ${status}`);
    return true;
  }
  return false;
}

export function deleteUser(userId: number, deletedBy: number): boolean {
  const db = getDb();
  // Don't allow deleting the last superadmin
  const user = findUserById(userId);
  if (user?.role === 'superadmin') {
    const count = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'superadmin'").get() as { c: number };
    if (count.c <= 1) return false;
  }

  const result = db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  if (result.changes > 0) {
    logAudit(deletedBy, 'DELETE_USER', 'user', userId, `Deleted user: ${user?.email}`);
    return true;
  }
  return false;
}

// Check if requester can manage target user
export function canManageUser(requester: User, targetUserId: number): boolean {
  if (requester.role === 'superadmin') return true;

  // admin_liga can only manage users in their leagues
  const db = getDb();
  const targetUser = findUserById(targetUserId);
  if (!targetUser) return false;

  // admin_liga cannot manage superadmins
  if (targetUser.role === 'superadmin') return false;

  // Check if both share a league where requester is admin
  const sharedLeague = db.prepare(`
    SELECT 1 FROM league_users lu1
    JOIN league_users lu2 ON lu1.league_id = lu2.league_id
    WHERE lu1.user_id = ? AND lu2.user_id = ? AND lu1.role = 'admin'
  `).get(requester.id, targetUserId);

  return !!sharedLeague;
}