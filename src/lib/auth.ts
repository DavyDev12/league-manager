import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { initDatabase, getUserById, getUserByEmail, dbExec, logAudit } from './db';
import type { User, UserRole, UserStatus, JwtPayload } from './types';

const SALT_ROUNDS = 12;
const COOKIE_NAME = 'lm_token';
const TOKEN_EXPIRY = '7d';

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is required');
  }
  return secret;
}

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
  return jwt.sign(payload, getJwtSecret(), { expiresIn: TOKEN_EXPIRY });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, getJwtSecret()) as JwtPayload;
  } catch {
    return null;
  }
}

export async function setAuthCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60, // 7 days
    path: '/',
  });
}

export async function clearAuthCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function getAuthToken(): Promise<string | undefined> {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE_NAME)?.value;
}

export async function getCurrentUser(): Promise<User | null> {
  await initDatabase();
  const token = await getAuthToken();
  if (!token) return null;

  const payload = verifyToken(token);
  if (!payload) return null;

  const user = await getUserById(payload.userId);
  if (!user || user.status !== 'active') return null;

  return user;
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<{ user: User; token: string } | null> {
  await initDatabase();
  const user = await getUserByEmail(email);
  if (!user || user.status !== 'active') return null;

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) return null;

  // Update last login
  await dbExec('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);

  const token = generateToken(user);
  return { user, token };
}

export async function createUser(
  email: string,
  password: string,
  name: string,
  role: UserRole,
  createdBy: number
): Promise<User> {
  await initDatabase();
  const hash = await hashPassword(password);

  const result = await dbExec(
    'INSERT INTO users (email, password_hash, name, role, status) VALUES (?, ?, ?, ?, ?)',
    [email.toLowerCase().trim(), hash, name.trim(), role, 'active']
  );

  const userId = Number(result.lastInsertRowid ?? 0);
  const userResult = await dbExec('SELECT * FROM users WHERE id = ?', [userId]);
  const user = userResult.rows[0] as unknown as User;

  await logAudit(createdBy, 'CREATE_USER', 'user', user.id, `Created ${role}: ${email}`);

  return user;
}

export async function updateUserStatus(
  userId: number,
  status: UserStatus,
  updatedBy: number
): Promise<boolean> {
  await initDatabase();
  const result = await dbExec(
    'UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [status, userId]
  );

  if (result.changes && result.changes > 0) {
    await logAudit(updatedBy, 'UPDATE_USER_STATUS', 'user', userId, `Status changed to ${status}`);
    return true;
  }
  return false;
}

export async function deleteUser(userId: number, deletedBy: number): Promise<boolean> {
  await initDatabase();
  const user = await getUserById(userId);

  // Prevent deleting last superadmin
  if (user?.role === 'superadmin') {
    const countResult = await dbExec(
      "SELECT COUNT(*) as c FROM users WHERE role = 'superadmin'",
      []
    );
    const count = Number((countResult.rows[0] as Record<string, unknown>)?.c ?? 0);
    if (count <= 1) return false;
  }

  const result = await dbExec('DELETE FROM users WHERE id = ?', [userId]);
  if (result.changes && result.changes > 0) {
    await logAudit(deletedBy, 'DELETE_USER', 'user', userId, `Deleted user: ${user?.email}`);
    return true;
  }
  return false;
}

export async function listAllUsers(role?: UserRole): Promise<User[]> {
  await initDatabase();
  if (role) {
    const result = await dbExec('SELECT * FROM users WHERE role = ? ORDER BY name', [role]);
    return result.rows as unknown as User[];
  }
  const result = await dbExec('SELECT * FROM users ORDER BY name', []);
  return result.rows as unknown as User[];
}