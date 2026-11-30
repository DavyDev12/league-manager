import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, paginate, type League, type LeagueStatus } from '@/lib/db';

const createLeagueSchema = z.object({
 name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
 short_name: z.string().max(20).optional().nullable(),
 logo_url: z.string().url().optional().nullable(),
 description: z.string().optional().nullable(),
 city: z.string().optional().nullable(),
 state: z.string().optional().nullable(),
 country: z.string().default('Brasil'),
 contact_person: z.string().optional().nullable(),
 contact_phone: z.string().optional().nullable(),
 contact_email: z.string().email().optional().nullable(),
 responsible_user_id: z.number().int().positive().optional().nullable(),
 sport_ids: z.array(z.number().int().positive()).optional(),
});

export async function GET(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
 if (user.role !== 'superadmin') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });

 const url = request.nextUrl;
 const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
 const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get('pageSize') || '20')));
 const search = url.searchParams.get('search') || '';
 const status = url.searchParams.get('status') as LeagueStatus | null;

 let whereClauses: string[] = [];
 let params: unknown[] = [];

 if (search) {
 whereClauses.push('(l.name LIKE ? OR l.short_name LIKE ? OR l.city LIKE ?)');
 const s = `%${search}%`;
 params.push(s, s, s);
 }
 if (status) {
 whereClauses.push('l.status = ?');
 params.push(status);
 }

 const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
 const query = `SELECT l.*, u.name as responsible_name FROM leagues l LEFT JOIN users u ON u.id = l.responsible_user_id ${where} ORDER BY l.name ASC`;
 const countQuery = `SELECT COUNT(*) as count FROM leagues l ${where}`;

 const result = await paginate<League & { responsible_name: string | null }>(query, countQuery, params, page, pageSize);

 return NextResponse.json(result);
}

export async function POST(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
 if (user.role !== 'superadmin') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });

 try {
 const body = await request.json();
 const validated = createLeagueSchema.parse(body);

 const db = getDb();

 if (validated.responsible_user_id) {
 const targetResult = await db.execute({ sql: "SELECT id, role, status FROM users WHERE id = ?", args: [validated.responsible_user_id] });
 const targetUser = targetResult.rows[0] as unknown as { id: number; role: string; status: string } | undefined;
 if (!targetUser) return NextResponse.json({ error: 'Usuário responsável não encontrado' }, { status: 400 });
 if (targetUser.role !== 'admin_liga') return NextResponse.json({ error: 'Usuário responsável deve ser admin_liga' }, { status: 400 });
 if (targetUser.status !== 'active') return NextResponse.json({ error: 'Usuário responsável está suspenso' }, { status: 400 });
 }

 const result = await db.execute({
 sql: `INSERT INTO leagues (name, short_name, logo_url, description, city, state, country, contact_person, contact_phone, contact_email, responsible_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
 args: [
 validated.name.trim(), validated.short_name?.trim() || null, validated.logo_url || null,
 validated.description || null, validated.city || null, validated.state || null,
 validated.country, validated.contact_person || null, validated.contact_phone || null,
 validated.contact_email || null, validated.responsible_user_id || null,
 ],
 });

 const leagueId = Number((result as any).lastInsertRowid);

 if (validated.sport_ids && validated.sport_ids.length > 0) {
 for (const sportId of validated.sport_ids) {
 await db.execute({ sql: "INSERT OR IGNORE INTO league_sports (league_id, sport_id) VALUES (?, ?)", args: [leagueId, sportId] });
 }
 }

 if (validated.responsible_user_id) {
 await db.execute({ sql: "INSERT OR IGNORE INTO league_users (user_id, league_id, role) VALUES (?, ?, 'admin')", args: [validated.responsible_user_id, leagueId] });
 }

 const leagueResult = await db.execute({ sql: 'SELECT * FROM leagues WHERE id = ?', args: [leagueId] });
 const league = leagueResult.rows[0] as unknown as League;

 await logAudit(user.id, 'CREATE_LEAGUE', 'league', leagueId, `Created league: ${league.name}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ league }, { status: 201 });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error creating league:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}