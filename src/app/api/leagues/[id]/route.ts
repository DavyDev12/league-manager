import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, type League, type LeagueStatus } from '@/lib/db';

const updateLeagueSchema = z.object({
 name: z.string().min(2).optional(),
 short_name: z.string().max(20).optional().nullable(),
 logo_url: z.string().url().optional().nullable(),
 description: z.string().optional().nullable(),
 city: z.string().optional().nullable(),
 state: z.string().optional().nullable(),
 country: z.string().optional(),
 contact_person: z.string().optional().nullable(),
 contact_phone: z.string().optional().nullable(),
 contact_email: z.string().email().optional().nullable(),
 responsible_user_id: z.number().int().positive().optional().nullable(),
 status: z.enum(['active', 'suspended', 'archived']).optional(),
 sport_ids: z.array(z.number().int().positive()).optional(),
});

export async function GET(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
 if (user.role !== 'superadmin') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });

 const leagueId = parseInt(params.id);
 if (isNaN(leagueId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 const db = getDb();
 const leagueResult = await db.execute({
 sql: `SELECT l.*, u.name as responsible_name FROM leagues l LEFT JOIN users u ON u.id = l.responsible_user_id WHERE l.id = ?`,
 args: [leagueId],
 });
 const league = leagueResult.rows[0] as unknown as (League & { responsible_name: string | null }) | undefined;

 if (!league) return NextResponse.json({ error: 'Liga não encontrada' }, { status: 404 });

 const sportsResult = await db.execute({
 sql: `SELECT s.id, s.name, s.icon FROM sports s JOIN league_sports ls ON ls.sport_id = s.id WHERE ls.league_id = ?`,
 args: [leagueId],
 });

 const adminsResult = await db.execute({
 sql: `SELECT u.id, u.name, u.email, lu.role FROM users u JOIN league_users lu ON lu.user_id = u.id WHERE lu.league_id = ? AND u.status = 'active' ORDER BY u.name`,
 args: [leagueId],
 });

 return NextResponse.json({ league, sports: sportsResult.rows, admins: adminsResult.rows });
}

export async function PATCH(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
 if (user.role !== 'superadmin') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });

 const leagueId = parseInt(params.id);
 if (isNaN(leagueId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 try {
 const body = await request.json();
 const validated = updateLeagueSchema.parse(body);

 const db = getDb();

 const existingResult = await db.execute({ sql: 'SELECT * FROM leagues WHERE id = ?', args: [leagueId] });
 const existing = existingResult.rows[0] as unknown as League | undefined;
 if (!existing) return NextResponse.json({ error: 'Liga não encontrada' }, { status: 404 });

 if (validated.responsible_user_id !== undefined && validated.responsible_user_id !== null) {
 const targetResult = await db.execute({ sql: "SELECT id, role, status FROM users WHERE id = ?", args: [validated.responsible_user_id] });
 const targetUser = targetResult.rows[0] as unknown as { id: number; role: string; status: string } | undefined;
 if (!targetUser) return NextResponse.json({ error: 'Usuário responsável não encontrado' }, { status: 400 });
 if (targetUser.role !== 'admin_liga') return NextResponse.json({ error: 'Usuário responsável deve ser admin_liga' }, { status: 400 });
 if (targetUser.status !== 'active') return NextResponse.json({ error: 'Usuário responsável está suspenso' }, { status: 400 });

 await db.execute({
 sql: "INSERT OR IGNORE INTO league_users (user_id, league_id, role) VALUES (?, ?, 'admin')",
 args: [validated.responsible_user_id, leagueId],
 });
 }

 const fields: string[] = [];
 const values: unknown[] = [];

 const fieldMap: Record<string, string> = {
 name: 'name', short_name: 'short_name', logo_url: 'logo_url', description: 'description',
 city: 'city', state: 'state', country: 'country', contact_person: 'contact_person',
 contact_phone: 'contact_phone', contact_email: 'contact_email',
 responsible_user_id: 'responsible_user_id', status: 'status',
 };

 for (const [key, col] of Object.entries(fieldMap)) {
 if (key in validated) {
 fields.push(`${col} = ?`);
 values.push((validated as Record<string, unknown>)[key]);
 }
 }

 if (fields.length > 0) {
 fields.push('updated_at = CURRENT_TIMESTAMP');
 values.push(leagueId);
 await db.execute({ sql: `UPDATE leagues SET ${fields.join(', ')} WHERE id = ?`, args: values as any[] });
 }

 if (validated.sport_ids !== undefined) {
 await db.execute({ sql: 'DELETE FROM league_sports WHERE league_id = ?', args: [leagueId] });
 for (const sportId of validated.sport_ids) {
 await db.execute({ sql: "INSERT INTO league_sports (league_id, sport_id) VALUES (?, ?)", args: [leagueId, sportId] });
 }
 }

 const updatedResult = await db.execute({ sql: 'SELECT * FROM leagues WHERE id = ?', args: [leagueId] });
 const updated = updatedResult.rows[0] as unknown as League;

 await logAudit(user.id, 'UPDATE_LEAGUE', 'league', leagueId, `Updated league: ${updated.name}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ league: updated });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error updating league:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}