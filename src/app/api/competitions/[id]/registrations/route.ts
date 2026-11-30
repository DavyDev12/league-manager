import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Competition, type TeamRegistration, type AthleteRegistration } from '@/lib/db';

const registerTeamSchema = z.object({
 team_id: z.number().int().positive('Equipe é obrigatória'),
 group_id: z.number().int().positive().optional().nullable(),
});

const approveTeamSchema = z.object({
 status: z.enum(['approved', 'rejected', 'cancelled']),
 notes: z.string().optional().nullable(),
});

const registerAthleteSchema = z.object({
 athlete_id: z.number().int().positive('Atleta é obrigatório'),
 team_registration_id: z.number().int().positive('Inscrição da equipe é obrigatória'),
 jersey_number: z.number().int().min(0).max(999).optional().nullable(),
 position: z.string().optional().nullable(),
});

export async function GET(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const competitionId = parseInt(params.id);
 if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 const db = getDb();
 const compResult = await db.execute({ sql: 'SELECT * FROM competitions WHERE id = ?', args: [competitionId] });
 const competition = compResult.rows[0] as unknown as Competition | undefined;
 if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, competition.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 const type = request.nextUrl.searchParams.get('type') || 'teams';

 if (type === 'athletes') {
 const teamRegId = request.nextUrl.searchParams.get('team_registration_id');
 let whereClause = 'ar.competition_id = ?';
 const queryParams: unknown[] = [competitionId];
 if (teamRegId) {
 whereClause += ' AND ar.team_registration_id = ?';
 queryParams.push(parseInt(teamRegId));
 }

 const athletesResult = await db.execute({
 sql: `SELECT ar.*, a.name as athlete_name, a.photo_url, t.name as team_name
 FROM athlete_registrations ar
 JOIN athletes a ON a.id = ar.athlete_id
 JOIN team_registrations tr ON tr.id = ar.team_registration_id
 JOIN teams t ON t.id = tr.team_id
 WHERE ${whereClause}
 ORDER BY a.name`,
 args: queryParams as any[],
 });

 return NextResponse.json({ athletes: athletesResult.rows });
 }

 const teamsResult = await db.execute({
 sql: `SELECT tr.*, t.name as team_name, t.shield_url, cg.name as group_name
 FROM team_registrations tr
 JOIN teams t ON t.id = tr.team_id
 LEFT JOIN competition_groups cg ON cg.id = tr.group_id
 WHERE tr.competition_id = ?
 ORDER BY t.name`,
 args: [competitionId],
 });

 return NextResponse.json({ teams: teamsResult.rows });
}

export async function POST(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const competitionId = parseInt(params.id);
 if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 try {
 const body = await request.json();
 const type = body.type || 'team';
 const db = getDb();

 const compResult = await db.execute({ sql: 'SELECT * FROM competitions WHERE id = ?', args: [competitionId] });
 const competition = compResult.rows[0] as unknown as Competition | undefined;
 if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, competition.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 if (type === 'athlete') {
 const validated = registerAthleteSchema.parse(body);

 const teamRegResult = await db.execute({
 sql: 'SELECT * FROM team_registrations WHERE id = ? AND competition_id = ?',
 args: [validated.team_registration_id, competitionId],
 });
 const teamReg = teamRegResult.rows[0] as unknown as TeamRegistration | undefined;
 if (!teamReg) return NextResponse.json({ error: 'Inscrição da equipe não encontrada nesta competição' }, { status: 400 });
 if (teamReg.status !== 'approved') return NextResponse.json({ error: 'Equipe não está aprovada nesta competição' }, { status: 400 });

 const athleteResult = await db.execute({ sql: 'SELECT * FROM athletes WHERE id = ?', args: [validated.athlete_id] });
 const athlete = athleteResult.rows[0] as unknown as { id: number; league_id: number; name: string } | undefined;
 if (!athlete) return NextResponse.json({ error: 'Atleta não encontrado' }, { status: 400 });
 if (athlete.league_id !== competition.league_id) return NextResponse.json({ error: 'Atleta não pertence a esta liga' }, { status: 400 });

 const existingResult = await db.execute({
 sql: 'SELECT id FROM athlete_registrations WHERE athlete_id = ? AND competition_id = ?',
 args: [validated.athlete_id, competitionId],
 });
 if (existingResult.rows.length > 0) return NextResponse.json({ error: 'Atleta já inscrito nesta competição' }, { status: 409 });

 const result = await db.execute({
 sql: `INSERT INTO athlete_registrations (athlete_id, team_registration_id, competition_id, jersey_number, position) VALUES (?, ?, ?, ?, ?)`,
 args: [validated.athlete_id, validated.team_registration_id, competitionId, validated.jersey_number ?? null, validated.position || null],
 });

 const regId = Number((result as any).lastInsertRowid);
 const regResult = await db.execute({ sql: 'SELECT * FROM athlete_registrations WHERE id = ?', args: [regId] });
 const reg = regResult.rows[0] as unknown as AthleteRegistration;

 await logAudit(user.id, 'REGISTER_ATHLETE', 'athlete_registration', regId, `Registered athlete ${validated.athlete_id} in competition ${competitionId}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ registration: reg }, { status: 201 });
 }

 const validated = registerTeamSchema.parse(body);

 if (competition.status !== 'planning' && competition.status !== 'registrations_open') {
 return NextResponse.json({ error: 'Competição não aceita inscrições no momento' }, { status: 400 });
 }

 if (competition.max_teams) {
 const countResult = await db.execute({
 sql: "SELECT COUNT(*) as c FROM team_registrations WHERE competition_id = ? AND status != 'cancelled'",
 args: [competitionId],
 });
 const currentCount = Number(countResult.rows[0]?.c ?? 0);
 if (currentCount >= competition.max_teams) {
 return NextResponse.json({ error: `Limite de ${competition.max_teams} equipes atingido` }, { status: 400 });
 }
 }

 const teamResult = await db.execute({ sql: 'SELECT * FROM teams WHERE id = ?', args: [validated.team_id] });
 const team = teamResult.rows[0] as unknown as { id: number; league_id: number; name: string; status: string } | undefined;
 if (!team) return NextResponse.json({ error: 'Equipe não encontrada' }, { status: 400 });
 if (team.league_id !== competition.league_id) return NextResponse.json({ error: 'Equipe não pertence a esta liga' }, { status: 400 });
 if (team.status !== 'active') return NextResponse.json({ error: 'Equipe não está ativa' }, { status: 400 });

 const existingResult = await db.execute({
 sql: 'SELECT id FROM team_registrations WHERE team_id = ? AND competition_id = ?',
 args: [validated.team_id, competitionId],
 });
 if (existingResult.rows.length > 0) return NextResponse.json({ error: 'Equipe já inscrita nesta competição' }, { status: 409 });

 if (validated.group_id) {
 const groupResult = await db.execute({
 sql: 'SELECT id FROM competition_groups WHERE id = ? AND competition_id = ?',
 args: [validated.group_id, competitionId],
 });
 if (groupResult.rows.length === 0) return NextResponse.json({ error: 'Grupo não pertence a esta competição' }, { status: 400 });
 }

 const result = await db.execute({
 sql: `INSERT INTO team_registrations (team_id, competition_id, group_id) VALUES (?, ?, ?)`,
 args: [validated.team_id, competitionId, validated.group_id || null],
 });

 const regId = Number((result as any).lastInsertRowid);
 const regResult = await db.execute({ sql: 'SELECT * FROM team_registrations WHERE id = ?', args: [regId] });
 const reg = regResult.rows[0] as unknown as TeamRegistration;

 await logAudit(user.id, 'REGISTER_TEAM', 'team_registration', regId, `Registered team ${validated.team_id} in competition ${competitionId}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ registration: reg }, { status: 201 });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error creating registration:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}

export async function PATCH(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const competitionId = parseInt(params.id);
 if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 try {
 const body = await request.json();
 const validated = approveTeamSchema.parse(body);
 const registrationId = body.registration_id;

 if (!registrationId) return NextResponse.json({ error: 'registration_id é obrigatório' }, { status: 400 });

 const db = getDb();
 const compResult = await db.execute({ sql: 'SELECT * FROM competitions WHERE id = ?', args: [competitionId] });
 const competition = compResult.rows[0] as unknown as Competition | undefined;
 if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, competition.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 const regResult = await db.execute({
 sql: 'SELECT * FROM team_registrations WHERE id = ? AND competition_id = ?',
 args: [registrationId, competitionId],
 });
 const reg = regResult.rows[0] as unknown as TeamRegistration | undefined;
 if (!reg) return NextResponse.json({ error: 'Inscrição não encontrada' }, { status: 404 });

 await db.execute({
 sql: `UPDATE team_registrations SET status = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP, notes = ? WHERE id = ?`,
 args: [validated.status, user.id, validated.notes || null, registrationId],
 });

 const updatedResult = await db.execute({ sql: 'SELECT * FROM team_registrations WHERE id = ?', args: [registrationId] });
 const updated = updatedResult.rows[0] as unknown as TeamRegistration;

 await logAudit(user.id, 'UPDATE_TEAM_REGISTRATION', 'team_registration', registrationId, `Status changed to ${validated.status}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ registration: updated });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error updating registration:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}