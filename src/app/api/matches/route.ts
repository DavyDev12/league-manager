import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, paginate, userHasLeagueAccess, type Match, type MatchStatus } from '@/lib/db';

const createMatchSchema = z.object({
 competition_id: z.number().int().positive('Competição é obrigatória'),
 group_id: z.number().int().positive().optional().nullable(),
 phase: z.string().default('group'),
 round: z.number().int().min(1).optional().nullable(),
 home_team_id: z.number().int().positive('Equipe mandante é obrigatória'),
 away_team_id: z.number().int().positive('Equipe visitante é obrigatória'),
 match_date: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/, 'Data inválida'),
 venue: z.string().optional().nullable(),
 referees: z.string().optional().nullable(),
});

export async function GET(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const url = request.nextUrl;
 const competitionId = parseInt(url.searchParams.get('competition_id') || '0');
 const teamId = parseInt(url.searchParams.get('team_id') || '0');
 const status = url.searchParams.get('status') as MatchStatus | null;
 const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
 const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get('pageSize') || '20')));

 if (!competitionId && !teamId) {
 return NextResponse.json({ error: 'competition_id ou team_id é obrigatório' }, { status: 400 });
 }

 let whereClauses: string[] = [];
 let params: unknown[] = [];

 if (competitionId) {
 const db = getDb();
 const compResult = await db.execute({ sql: 'SELECT league_id FROM competitions WHERE id = ?', args: [competitionId] });
 const comp = compResult.rows[0] as unknown as { league_id: number } | undefined;
 if (!comp) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });
 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, comp.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }
 whereClauses.push('m.competition_id = ?');
 params.push(competitionId);
 }

 if (teamId) {
 whereClauses.push('(m.home_team_id = ? OR m.away_team_id = ?)');
 params.push(teamId, teamId);
 }

 if (status) {
 whereClauses.push('m.status = ?');
 params.push(status);
 }

 const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
 const query = `SELECT m.*, ht.name as home_team_name, at.name as away_team_name, cg.name as group_name, c.name as competition_name
 FROM matches m
 LEFT JOIN teams ht ON ht.id = m.home_team_id
 LEFT JOIN teams at ON at.id = m.away_team_id
 LEFT JOIN competition_groups cg ON cg.id = m.group_id
 LEFT JOIN competitions c ON c.id = m.competition_id
 ${where} ORDER BY m.match_date ASC, m.round ASC`;
 const countQuery = `SELECT COUNT(*) as count FROM matches m ${where}`;

 const result = await paginate<Match & { home_team_name: string; away_team_name: string; group_name: string | null; competition_name: string }>(query, countQuery, params, page, pageSize);

 return NextResponse.json(result);
}

export async function POST(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 try {
 const body = await request.json();
 const validated = createMatchSchema.parse(body);

 const db = getDb();

 const compResult = await db.execute({ sql: 'SELECT * FROM competitions WHERE id = ?', args: [validated.competition_id] });
 const comp = compResult.rows[0] as unknown as { id: number; league_id: number; status: string } | undefined;
 if (!comp) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 400 });

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, comp.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 const homeRegResult = await db.execute({
 sql: "SELECT id FROM team_registrations WHERE team_id = ? AND competition_id = ? AND status = 'approved'",
 args: [validated.home_team_id, validated.competition_id],
 });
 if (homeRegResult.rows.length === 0) return NextResponse.json({ error: 'Equipe mandante não está inscrita/aprovada nesta competição' }, { status: 400 });

 const awayRegResult = await db.execute({
 sql: "SELECT id FROM team_registrations WHERE team_id = ? AND competition_id = ? AND status = 'approved'",
 args: [validated.away_team_id, validated.competition_id],
 });
 if (awayRegResult.rows.length === 0) return NextResponse.json({ error: 'Equipe visitante não está inscrita/aprovada nesta competição' }, { status: 400 });

 if (validated.home_team_id === validated.away_team_id) {
 return NextResponse.json({ error: 'Uma equipe não pode jogar contra si mesma' }, { status: 400 });
 }

 if (validated.group_id) {
 const groupResult = await db.execute({
 sql: 'SELECT id FROM competition_groups WHERE id = ? AND competition_id = ?',
 args: [validated.group_id, validated.competition_id],
 });
 if (groupResult.rows.length === 0) return NextResponse.json({ error: 'Grupo não pertence a esta competição' }, { status: 400 });
 }

 const result = await db.execute({
 sql: `INSERT INTO matches (competition_id, group_id, phase, round, home_team_id, away_team_id, match_date, venue, referees) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
 args: [
 validated.competition_id, validated.group_id || null, validated.phase,
 validated.round || null, validated.home_team_id, validated.away_team_id,
 validated.match_date, validated.venue || null, validated.referees || null,
 ],
 });

 const matchId = Number((result as any).lastInsertRowid);
 const matchResult = await db.execute({ sql: 'SELECT * FROM matches WHERE id = ?', args: [matchId] });
 const match = matchResult.rows[0] as unknown as Match;

 await logAudit(user.id, 'CREATE_MATCH', 'match', matchId, `Created match: team ${validated.home_team_id} vs ${validated.away_team_id}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ match }, { status: 201 });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error creating match:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}