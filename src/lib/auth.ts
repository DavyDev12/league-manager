import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDb, initDatabase, type User, type UserRole, type UserStatus, logAudit } from './db';

const JWT_SECRET = process.env.JWT_SECRET || 'league-manager-secret-change-in-production';
const SALT_ROUNDS = 12;

let initialized = false;

async function ensureInit() {
 if (!initialized) {
 await initDatabase();
 initialized = true;
 }
}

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

export async function getUserFromToken(token: string): Promise<User | null> {
 await ensureInit();
 const payload = verifyToken(token);
 if (!payload) return null;

 const db = getDb();
 const result = await db.execute({
 sql: 'SELECT * FROM users WHERE id = ? AND status = ?',
 args: [payload.userId, 'active'],
 });
 const row = result.rows[0];
 if (!row) return null;
 return row as unknown as User;
}

export async function createUser(
 email: string,
 password: string,
 name: string,
 role: UserRole,
 createdBy: number
): Promise<User> {
 await ensureInit();
 const db = getDb();
 const hash = bcrypt.hashSync(password, SALT_ROUNDS);

 const result = await db.execute({
 sql: 'INSERT INTO users (email, password_hash, name, role, status) VALUES (?, ?, ?, ?, ?)',
 args: [email.toLowerCase().trim(), hash, name.trim(), role, 'active'],
 });

 const userId = Number((result as any).lastInsertRowid);
 const userResult = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [userId] });
 const user = userResult.rows[0] as unknown as User;

 await logAudit(createdBy, 'CREATE_USER', 'user', user.id, `Created ${role}: ${email}`);

 return user;
}

export async function findUserByEmail(email: string): Promise<User | undefined> {
 await ensureInit();
 const db = getDb();
 const result = await db.execute({
 sql: 'SELECT * FROM users WHERE email = ?',
 args: [email.toLowerCase().trim()],
 });
 const row = result.rows[0];
 return row ? (row as unknown as User) : undefined;
}

export async function findUserById(id: number): Promise<User | undefined> {
 await ensureInit();
 const db = getDb();
 const result = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] });
 const row = result.rows[0];
 return row ? (row as unknown as User) : undefined;
}

export async function listUsers(role?: UserRole): Promise<User[]> {
 await ensureInit();
 const db = getDb();
 if (role) {
 const result = await db.execute({ sql: 'SELECT * FROM users WHERE role = ? ORDER BY name', args: [role] });
 return result.rows as unknown as User[];
 }
 const result = await db.execute({ sql: 'SELECT * FROM users ORDER BY name', args: [] });
 return result.rows as unknown as User[];
}

export async function updateUserStatus(userId: number, status: UserStatus, updatedBy: number): Promise<boolean> {
 await ensureInit();
 const db = getDb();
 const result = await db.execute({
 sql: 'UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
 args: [status, userId],
 });

 if ((result as any).changes && (result as any).changes > 0) {
 await logAudit(updatedBy, 'UPDATE_USER_STATUS', 'user', userId, `Status changed to ${status}`);
 return true;
 }
 return false;
}

export async function deleteUser(userId: number, deletedBy: number): Promise<boolean> {
 await ensureInit();
 const db = getDb();
 const user = await findUserById(userId);
 if (user?.role === 'superadmin') {
 const countResult = await db.execute({ sql: "SELECT COUNT(*) as c FROM users WHERE role = 'superadmin'", args: [] });
 const count = Number(countResult.rows[0]?.c ?? 0);
 if (count <= 1) return false;
 }

 const result = await db.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [userId] });
 if ((result as any).changes && (result as any).changes > 0) {
 await logAudit(deletedBy, 'DELETE_USER', 'user', userId, `Deleted user: ${user?.email}`);
 return true;
 }
 return false;
}

export async function canManageUser(requester: User, targetUserId: number): Promise<boolean> {
 if (requester.role === 'superadmin') return true;

 await ensureInit();
 const db = getDb();
 const targetUser = await findUserById(targetUserId);
 if (!targetUser) return false;

 if (targetUser.role === 'superadmin') return false;

 const result = await db.execute({
 sql: `SELECT 1 FROM league_users lu1
 JOIN league_users lu2 ON lu1.league_id = lu2.league_id
 WHERE lu1.user_id = ? AND lu2.user_id = ? AND lu1.role = 'admin'`,
 args: [requester.id, targetUserId],
 });

 return result.rows.length > 0;
}