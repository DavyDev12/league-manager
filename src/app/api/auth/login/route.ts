import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { findUserByEmail, verifyPassword, generateToken } from '@/lib/auth';
import { getDb, logAudit } from '@/lib/db';

const loginSchema = z.object({
 email: z.string().email('Email inválido'),
 password: z.string().min(1, 'Senha é obrigatória'),
});

export async function POST(request: NextRequest) {
 try {
 const body = await request.json();
 const validated = loginSchema.parse(body);

 const user = await findUserByEmail(validated.email);
 if (!user) {
 return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
 }

 if (user.status === 'suspended') {
 return NextResponse.json({ error: 'Conta suspensa. Contate o administrador.' }, { status: 403 });
 }

 const validPassword = await verifyPassword(validated.password, user.password_hash);
 if (!validPassword) {
 await logAudit(user.id, 'LOGIN_FAILED', 'user', user.id, 'Invalid password attempt');
 return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
 }

 const token = generateToken(user);

 // Update last_login_at
 const db = getDb();
 await db.execute({ sql: 'UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', args: [user.id] });

 await logAudit(user.id, 'LOGIN_SUCCESS', 'user', user.id, `Login as ${user.role}`);

 return NextResponse.json({
 user: { id: user.id, email: user.email, name: user.name, role: user.role },
 token,
 });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}