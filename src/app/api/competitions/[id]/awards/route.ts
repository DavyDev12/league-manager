import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Competition, type Award } from '@/lib/db';

const createAwardSchema = z.object({
 award_type: z.enum(['champion', 'runner_up', 'third_place', 'top_scorer', 'best_player', 'best_goalkeeper', 'fair_play', 'custom']),
 team_id: z.number().int().positive().optional().nullable(),
 athlete_id: z.number().int().positive().optional().nullable(),
 custom_label: z.string().optional().nullable(),
});

export async function GET(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const competitionId = parseInt(params.id);
 if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 const db = getDb();
 const competition = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId) as Competition | undefined;
 if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

 if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, competition.league_id)) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 const awards = db.prepare(`
 SELECT aw.*, t.name as team_name, t.shield_url, a.name as athlete_name, a.photo_url
 FROM awards aw
 LEFT JOIN teams t ON t.id = aw.team_id
 LEFT JOIN athletes a ON a.id = aw.award_type IN ('top_scorer', 'best_player', 'best_goalkeeper') AND a.id = aw.athlete_id
 WHERE aw.competition_id = ?
 ORDER BY
 CASE aw.award_type
 WHEN 'champion' THEN 1
 WHEN 'runner_up' THEN 2
 WHEN 'third_place' THEN 3
 WHEN 'top_scorer' THEN 4
 WHEN 'best_player' THEN 5
 WHEN 'best_goalkeeper' THEN 6
 WHEN 'fair_play' THEN 7
 ELSE 8
 END,
 aw.awarded_at ASC
 `).all(competitionId) as Array<Award & { team_name: string | null; shield_url: string | null; athlete_name: string | null; photo_url: string | null }>;

 return NextResponse.json({ awards });
}

export async function POST(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const competitionId = parseInt(params.id);
 if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 try {
 const body = await request.json();
 const validated = createAwardSchema.parse(body);

 const db = getDb();
 const competition = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId) as Competition | undefined;
 if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

 if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, competition.league_id)) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 // Validate that either team_id or athlete_id is provided (or both for team+player awards)
 if (!validated.team_id && !validated.athlete_id) {
 return NextResponse.json({ error: 'É necessário informar equipe ou atleta' }, { status: 400 });
 }

 // Verify team belongs to this competition if provided
 if (validated.team_id) {
 const reg = db.prepare("SELECT id FROM team_registrations WHERE team_id = ? AND competition_id = ? AND status = 'approved'").get(validated.team_id, competitionId) as { id: number } | undefined;
 if (!reg) return NextResponse.json({ error: 'Equipe não está inscrita/aprovada nesta competição' }, { status: 400 });
 }

 // Verify athlete is registered in this competition if provided
 if (validated.athlete_id) {
 const reg = db.prepare("SELECT id FROM athlete_registrations WHERE athlete_id = ? AND competition_id = ? AND status = 'active'").get(validated.athlete_id, competitionId) as { id: number } | undefined;
 if (!reg) return NextResponse.json({ error: 'Atleta não está inscrito/eligível nesta competição' }, { status: 400 });
 }

 // Custom awards require a label
 if (validated.award_type === 'custom' && !validated.custom_label) {
 return NextResponse.json({ error: 'Premiação personalizada requer custom_label' }, { status: 400 });
 }

 const result = db.prepare(`
 INSERT INTO awards (competition_id, award_type, team_id, athlete_id, custom_label)
 VALUES (?, ?, ?, ?, ?)
 `).run(
 competitionId,
 validated.award_type,
 validated.team_id || null,
 validated.athlete_id || null,
 validated.custom_label || null
 );

 const awardId = Number(result.lastInsertRowid);
 const award = db.prepare(`
 SELECT aw.*, t.name as team_name, a.name as athlete_name
 FROM awards aw
 LEFT JOIN teams t ON t.id = aw.team_id
 LEFT JOIN athletes a ON a.id = aw.athlete_id
 WHERE aw.id = ?
 `).get(awardId) as Award & { team_name: string | null; athlete_name: string | null };

 logAudit(user.id, 'CREATE_AWARD', 'award', awardId, `${validated.award_type} awarded in competition ${competitionId}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ award }, { status: 201 });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error creating award:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}

export async function DELETE(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const competitionId = parseInt(params.id);
 if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 const awardId = parseInt(request.nextUrl.searchParams.get('award_id') || '0');
 if (!awardId) return NextResponse.json({ error: 'award_id é obrigatório' }, { status: 400 });

 const db = getDb();
 const competition = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId) as Competition | undefined;
 if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

 if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, competition.league_id)) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 const award = db.prepare('SELECT * FROM awards WHERE id = ? AND competition_id = ?').get(awardId, competitionId) as Award | undefined;
 if (!award) return NextResponse.json({ error: 'Premiação não encontrada nesta competição' }, { status: 404 });

 db.prepare('DELETE FROM awards WHERE id = ?').run(awardId);

 logAudit(user.id, 'DELETE_AWARD', 'award', awardId, `Deleted ${award.award_type} from competition ${competitionId}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ deleted: true });
}