import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, paginate, userHasLeagueAccess, type Staff, type StaffCategory, type StaffStatus } from '@/lib/db';

const DIRIGENTE_ROLES = ['presidente', 'vice_presidente', 'diretor', 'coordenador', 'representante', 'responsavel_equipe'];
const COMISSAO_ROLES = ['tecnico', 'auxiliar_tecnico', 'preparador_fisico', 'preparador_goleiros', 'fisioterapeuta', 'medico', 'analista_desempenho', 'outro'];

const createStaffSchema = z.object({
 name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
 team_id: z.number().int().positive('Equipe é obrigatória'),
 league_id: z.number().int().positive('Liga é obrigatória'),
 category: z.enum(['dirigente', 'comissao_tecnica'], { errorMap: () => ({ message: 'Categoria deve ser dirigente ou comissao_tecnica' }) }),
 role: z.string().min(1, 'Função é obrigatória'),
 start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve ser YYYY-MM-DD').optional().nullable(),
 end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve ser YYYY-MM-DD').optional().nullable(),
 phone: z.string().optional().nullable(),
 email: z.string().email().optional().nullable(),
});

export async function GET(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const url = request.nextUrl;
 const leagueId = parseInt(url.searchParams.get('league_id') || '0');
 const teamId = parseInt(url.searchParams.get('team_id') || '0');
 const category = url.searchParams.get('category') as StaffCategory | null;
 const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
 const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get('pageSize') || '20')));
 const search = url.searchParams.get('search') || '';
 const status = url.searchParams.get('status') as StaffStatus | null;

 let whereClauses: string[] = [];
 let params: unknown[] = [];

 if (user.role === 'admin_liga') {
 if (leagueId && !(await userHasLeagueAccess(user.id, leagueId))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }
 if (!leagueId) {
 whereClauses.push(`s.league_id IN (SELECT league_id FROM league_users WHERE user_id = ?)`);
 params.push(user.id);
 } else {
 whereClauses.push('s.league_id = ?');
 params.push(leagueId);
 }
 } else {
 if (leagueId) {
 whereClauses.push('s.league_id = ?');
 params.push(leagueId);
 }
 }

 if (teamId) {
 whereClauses.push('s.team_id = ?');
 params.push(teamId);
 }
 if (category) {
 whereClauses.push('s.category = ?');
 params.push(category);
 }
 if (search) {
 whereClauses.push('(s.name LIKE ? OR s.role LIKE ?)');
 const s = `%${search}%`;
 params.push(s, s);
 }
 if (status) {
 whereClauses.push('s.status = ?');
 params.push(status);
 }

 const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
 const query = `SELECT s.*, t.name as team_name, l.name as league_name FROM staff s LEFT JOIN teams t ON t.id = s.team_id LEFT JOIN leagues l ON l.id = s.league_id ${where} ORDER BY s.category, s.role, s.name ASC`;
 const countQuery = `SELECT COUNT(*) as count FROM staff s ${where}`;

 const result = await paginate<Staff & { team_name: string; league_name: string }>(query, countQuery, params, page, pageSize);

 return NextResponse.json(result);
}

export async function POST(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 try {
 const body = await request.json();
 const validated = createStaffSchema.parse(body);

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, validated.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 if (validated.category === 'dirigente' && !DIRIGENTE_ROLES.includes(validated.role)) {
 return NextResponse.json({ error: `Função inválida para dirigente. Opções: ${DIRIGENTE_ROLES.join(', ')}` }, { status: 400 });
 }
 if (validated.category === 'comissao_tecnica' && !COMISSAO_ROLES.includes(validated.role)) {
 return NextResponse.json({ error: `Função inválida para comissão técnica. Opções: ${COMISSAO_ROLES.join(', ')}` }, { status: 400 });
 }

 const db = getDb();

 const teamResult = await db.execute({ sql: 'SELECT id, league_id, status FROM teams WHERE id = ?', args: [validated.team_id] });
 const team = teamResult.rows[0] as unknown as { id: number; league_id: number; status: string } | undefined;
 if (!team) return NextResponse.json({ error: 'Equipe não encontrada' }, { status: 400 });
 if (team.league_id !== validated.league_id) return NextResponse.json({ error: 'Equipe não pertence a esta liga' }, { status: 400 });

 const result = await db.execute({
 sql: `INSERT INTO staff (name, team_id, league_id, category, role, start_date, end_date, phone, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
 args: [
 validated.name.trim(), validated.team_id, validated.league_id, validated.category, validated.role,
 validated.start_date || null, validated.end_date || null, validated.phone || null, validated.email || null,
 ],
 });

 const staffId = Number((result as any).lastInsertRowid);
 const staffResult = await db.execute({ sql: 'SELECT * FROM staff WHERE id = ?', args: [staffId] });
 const staff = staffResult.rows[0] as unknown as Staff;

 await logAudit(user.id, 'CREATE_STAFF', 'staff', staffId, `Created ${validated.category}/${validated.role}: ${staff.name} for team ${validated.team_id}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ staff }, { status: 201 });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error creating staff:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}