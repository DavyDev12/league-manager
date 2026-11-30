import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken, createUser, listUsers, canManageUser, findUserById } from '@/lib/auth';
import { getDb, logAudit, type UserRole } from '@/lib/db';

const createUserSchema = z.object({
 email: z.string().email('Email inválido'),
 password: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres'),
 name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
 role: z.enum(['superadmin', 'admin_liga'], {
 errorMap: () => ({ message: 'Role deve ser superadmin ou admin_liga' }),
 }),
 leagueIds: z.array(z.number()).optional(),
});

export async function GET(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 if (user.role === 'superadmin') {
 const roleFilter = request.nextUrl.searchParams.get('role') as UserRole | null;
 const users = await listUsers(roleFilter || undefined);
 return NextResponse.json({
 users: users.map(u => ({ id: u.id, email: u.email, name: u.name, role: u.role, status: u.status, created_at: u.created_at })),
 });
 }

 const db = getDb();
 const result = await db.execute({
 sql: `SELECT DISTINCT u.id, u.email, u.name, u.role, u.status, u.created_at
 FROM users u
 JOIN league_users lu_target ON lu_target.user_id = u.id
 JOIN league_users lu_req ON lu_req.league_id = lu_target.league_id
 WHERE lu_req.user_id = ? AND lu_req.role = 'admin'
 ORDER BY u.name`,
 args: [user.id],
 });

 return NextResponse.json({ users: result.rows });
}

export async function POST(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const requester = await getUserFromToken(token);
 if (!requester) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 try {
 const body = await request.json();
 const validated = createUserSchema.parse(body);

 if (validated.role === 'superadmin' && requester.role !== 'superadmin') {
 return NextResponse.json({ error: 'Apenas superadministradores podem criar outros superadministradores' }, { status: 403 });
 }

 if (requester.role === 'admin_liga') {
 if (validated.role !== 'admin_liga') {
 return NextResponse.json({ error: 'Administradores de liga só podem criar outros administradores de liga' }, { status: 403 });
 }
 if (!validated.leagueIds || validated.leagueIds.length === 0) {
 return NextResponse.json({ error: 'É necessário vincular o usuário a pelo menos uma liga' }, { status: 400 });
 }
 const db = getDb();
 for (const leagueId of validated.leagueIds) {
 const membership = await db.execute({
 sql: "SELECT 1 FROM league_users WHERE user_id = ? AND league_id = ? AND role = 'admin'",
 args: [requester.id, leagueId],
 });
 if (membership.rows.length === 0) {
 return NextResponse.json({ error: `Você não é administrador da liga ${leagueId}` }, { status: 403 });
 }
 }
 }

 const db = getDb();
 const existingResult = await db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [validated.email.toLowerCase().trim()] });
 if (existingResult.rows.length > 0) {
 return NextResponse.json({ error: 'Email já cadastrado' }, { status: 409 });
 }

 const newUser = await createUser(validated.email, validated.password, validated.name, validated.role, requester.id);

 if (validated.leagueIds && validated.leagueIds.length > 0) {
 for (const leagueId of validated.leagueIds) {
 await db.execute({
 sql: "INSERT OR IGNORE INTO league_users (user_id, league_id, role) VALUES (?, ?, 'admin')",
 args: [newUser.id, leagueId],
 });
 }
 await logAudit(requester.id, 'ASSIGN_USER_LEAGUES', 'league_user', newUser.id, `Assigned to leagues: ${validated.leagueIds.join(', ')}`);
 }

 return NextResponse.json({
 user: { id: newUser.id, email: newUser.email, name: newUser.name, role: newUser.role, status: newUser.status },
 }, { status: 201 });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}