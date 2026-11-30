import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, paginate, userHasLeagueAccess, type Competition, type DisciplinaryRecord, type SuspensionRule } from '@/lib/db';

const createDisciplinarySchema = z.object({
 athlete_id: z.number().int().positive('Atleta é obrigatório'),
 match_id: z.number().int().positive().optional().nullable(),
 record_type: z.enum(['yellow_card', 'red_card', 'warning', 'suspension', 'fine', 'other']),
 description: z.string().optional().nullable(),
 suspension_matches: z.number().int().min(0).default(0),
});

const createSuspensionRuleSchema = z.object({
 rule_type: z.enum(['yellow_card_accumulation', 'red_card_auto', 'custom']),
 threshold: z.number().int().min(1),
 suspension_matches: z.number().int().min(1),
 description: z.string().optional().nullable(),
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

 const url = request.nextUrl;
 const type = url.searchParams.get('type') || 'records';

 if (type === 'rules') {
 const rulesResult = await db.execute({
 sql: 'SELECT * FROM suspension_rules WHERE competition_id = ? ORDER BY rule_type',
 args: [competitionId],
 });
 return NextResponse.json({ rules: rulesResult.rows });
 }

 if (type === 'suspended') {
 const suspendedResult = await db.execute({
 sql: `SELECT dr.*, a.name as athlete_name, t.name as team_name
 FROM disciplinary_records dr
 JOIN athletes a ON a.id = dr.athlete_id
 LEFT JOIN teams t ON t.id = a.team_id
 WHERE dr.competition_id = ?
 AND dr.record_type = 'suspension'
 AND (dr.suspension_end_date IS NULL OR dr.suspension_end_date >= date('now'))
 AND dr.resolved_at IS NULL
 ORDER BY a.name`,
 args: [competitionId],
 });

 const rulesResult = await db.execute({
 sql: "SELECT * FROM suspension_rules WHERE competition_id = ?",
 args: [competitionId],
 });
 const rules = rulesResult.rows as unknown as SuspensionRule[];
 const autoSuspended: Array<{ athlete_id: number; athlete_name: string; team_name: string | null; reason: string }> = [];

 for (const rule of rules) {
 if (rule.rule_type === 'yellow_card_accumulation') {
 const offendersResult = await db.execute({
 sql: `SELECT me.athlete_id, a.name as athlete_name, t.name as team_name, COUNT(*) as card_count
 FROM match_events me
 JOIN athletes a ON a.id = me.athlete_id
 JOIN teams t ON t.id = me.team_id
 JOIN matches m ON m.id = me.match_id
 WHERE m.competition_id = ? AND me.event_type = 'yellow_card' AND m.status = 'finished' AND m.confirmed_at IS NOT NULL
 GROUP BY me.athlete_id
 HAVING card_count >= ?`,
 args: [competitionId, rule.threshold],
 });
 const offenders = offendersResult.rows as unknown as Array<{ athlete_id: number; athlete_name: string; team_name: string; card_count: number }>;

 for (const o of offenders) {
 const existingResult = await db.execute({
 sql: "SELECT id FROM disciplinary_records WHERE athlete_id = ? AND competition_id = ? AND record_type = 'suspension' AND resolved_at IS NULL",
 args: [o.athlete_id, competitionId],
 });
 if (existingResult.rows.length === 0) {
 autoSuspended.push({ athlete_id: o.athlete_id, athlete_name: o.athlete_name, team_name: o.team_name, reason: `${o.card_count} cartões amarelos (limite: ${rule.threshold})` });
 }
 }
 }
 }

 return NextResponse.json({ suspended: suspendedResult.rows, autoSuspended });
 }

 const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
 const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get('pageSize') || '20')));
 const athleteId = parseInt(url.searchParams.get('athlete_id') || '0');

 let whereClauses = ['dr.competition_id = ?'];
 let queryParams: unknown[] = [competitionId];

 if (athleteId) {
 whereClauses.push('dr.athlete_id = ?');
 queryParams.push(athleteId);
 }

 const where = `WHERE ${whereClauses.join(' AND ')}`;
 const query = `SELECT dr.*, a.name as athlete_name, t.name as team_name, u.name as issued_by_name
 FROM disciplinary_records dr
 JOIN athletes a ON a.id = dr.athlete_id
 LEFT JOIN teams t ON t.id = a.team_id
 LEFT JOIN users u ON u.id = dr.issued_by
 ${where} ORDER BY dr.issued_at DESC`;
 const countQuery = `SELECT COUNT(*) as count FROM disciplinary_records dr ${where}`;

 const result = await paginate<DisciplinaryRecord & { athlete_name: string; team_name: string | null; issued_by_name: string | null }>(query, countQuery, queryParams, page, pageSize);

 return NextResponse.json(result);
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
 const type = body.type || 'record';
 const db = getDb();

 const compResult = await db.execute({ sql: 'SELECT * FROM competitions WHERE id = ?', args: [competitionId] });
 const competition = compResult.rows[0] as unknown as Competition | undefined;
 if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, competition.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 if (type === 'rule') {
 const validated = createSuspensionRuleSchema.parse(body);

 const result = await db.execute({
 sql: `INSERT INTO suspension_rules (competition_id, rule_type, threshold, suspension_matches, description) VALUES (?, ?, ?, ?, ?)`,
 args: [competitionId, validated.rule_type, validated.threshold, validated.suspension_matches, validated.description || null],
 });

 const ruleId = Number((result as any).lastInsertRowid);
 const ruleResult = await db.execute({ sql: 'SELECT * FROM suspension_rules WHERE id = ?', args: [ruleId] });
 const rule = ruleResult.rows[0] as unknown as SuspensionRule;

 await logAudit(user.id, 'CREATE_SUSPENSION_RULE', 'suspension_rule', ruleId, `Created ${validated.rule_type} rule for competition ${competitionId}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ rule }, { status: 201 });
 }

 const validated = createDisciplinarySchema.parse(body);

 const athleteResult = await db.execute({
 sql: `SELECT a.id, a.name, a.team_id, a.league_id FROM athletes a WHERE a.id = ?`,
 args: [validated.athlete_id],
 });
 const athlete = athleteResult.rows[0] as unknown as { id: number; name: string; team_id: number | null; league_id: number } | undefined;

 if (!athlete) return NextResponse.json({ error: 'Atleta não encontrado' }, { status: 400 });
 if (athlete.league_id !== competition.league_id) return NextResponse.json({ error: 'Atleta não pertence a esta liga' }, { status: 400 });

 if (validated.match_id) {
 const matchResult = await db.execute({
 sql: 'SELECT id FROM matches WHERE id = ? AND competition_id = ?',
 args: [validated.match_id, competitionId],
 });
 if (matchResult.rows.length === 0) return NextResponse.json({ error: 'Partida não pertence a esta competição' }, { status: 400 });
 }

 let suspensionEndDate: string | null = null;
 if (validated.record_type === 'suspension' && validated.suspension_matches > 0) {
 const endDate = new Date();
 endDate.setDate(endDate.getDate() + validated.suspension_matches * 7);
 suspensionEndDate = endDate.toISOString().split('T')[0];
 }

 const result = await db.execute({
 sql: `INSERT INTO disciplinary_records (athlete_id, competition_id, match_id, record_type, description, suspension_matches, suspension_start_date, suspension_end_date, issued_by) VALUES (?, ?, ?, ?, ?, ?, date('now'), ?, ?)`,
 args: [
 validated.athlete_id, competitionId, validated.match_id || null,
 validated.record_type, validated.description || null, validated.suspension_matches,
 suspensionEndDate, user.id,
 ],
 });

 const recordId = Number((result as any).lastInsertRowid);
 const recordResult = await db.execute({ sql: 'SELECT * FROM disciplinary_records WHERE id = ?', args: [recordId] });
 const record = recordResult.rows[0] as unknown as DisciplinaryRecord;

 await logAudit(user.id, 'CREATE_DISCIPLINARY_RECORD', 'disciplinary_record', recordId, `${validated.record_type} for athlete ${validated.athlete_id} in competition ${competitionId}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ record }, { status: 201 });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error creating disciplinary record:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}