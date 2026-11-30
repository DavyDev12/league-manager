import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, paginate, userHasLeagueAccess, type Competition, type CompetitionStatus, type CompetitionFormatType } from '@/lib/db';

const createCompetitionSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  league_id: z.number().int().positive('Liga é obrigatória'),
  sport_id: z.number().int().positive().optional().nullable(),
  season_id: z.number().int().positive().optional().nullable(),
  category: z.string().optional().nullable(),
  age_range: z.string().optional().nullable(),
  regulations: z.string().optional().nullable(),
  logo_url: z.string().url().optional().nullable(),
  format_type: z.enum(['round_robin', 'groups_knockout', 'knockout', 'double_knockout', 'friendly']).default('round_robin'),
  max_teams: z.number().int().positive().optional().nullable(),
  points_win: z.number().int().min(0).default(3),
  points_draw: z.number().int().min(0).default(1),
  points_loss: z.number().int().min(0).default(0),
  tiebreakers: z.array(z.string()).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const url = request.nextUrl;
  const leagueId = parseInt(url.searchParams.get('league_id') || '0');
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
  const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get('pageSize') || '20')));
  const search = url.searchParams.get('search') || '';
  const status = url.searchParams.get('status') as CompetitionStatus | null;

  let whereClauses: string[] = [];
  let params: unknown[] = [];

  if (user.role === 'admin_liga') {
    if (leagueId && !userHasLeagueAccess(user.id, leagueId)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }
    if (!leagueId) {
      whereClauses.push(`c.league_id IN (SELECT league_id FROM league_users WHERE user_id = ?)`);
      params.push(user.id);
    } else {
      whereClauses.push('c.league_id = ?');
      params.push(leagueId);
    }
  } else {
    if (leagueId) {
      whereClauses.push('c.league_id = ?');
      params.push(leagueId);
    }
  }

  if (search) {
    whereClauses.push('(c.name LIKE ? OR c.category LIKE ?)');
    const s = `%${search}%`;
    params.push(s, s);
  }
  if (status) {
    whereClauses.push('c.status = ?');
    params.push(status);
  }

  const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const query = `SELECT c.*, l.name as league_name, s.name as season_name, sp.name as sport_name
    FROM competitions c
    LEFT JOIN leagues l ON l.id = c.league_id
    LEFT JOIN seasons s ON s.id = c.season_id
    LEFT JOIN sports sp ON sp.id = c.sport_id
    ${where} ORDER BY c.start_date DESC, c.name ASC`;
  const countQuery = `SELECT COUNT(*) as count FROM competitions c ${where}`;

  const result = paginate<Competition & { league_name: string; season_name: string | null; sport_name: string | null }>(query, countQuery, params, page, pageSize);

  return NextResponse.json(result);
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  try {
    const body = await request.json();
    const validated = createCompetitionSchema.parse(body);

    if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, validated.league_id)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    const db = getDb();

    // Verify league exists and is active
    const league = db.prepare('SELECT id, status FROM leagues WHERE id = ?').get(validated.league_id) as { id: number; status: string } | undefined;
    if (!league) return NextResponse.json({ error: 'Liga não encontrada' }, { status: 400 });
    if (league.status !== 'active') return NextResponse.json({ error: 'Liga não está ativa' }, { status: 400 });

    // Verify season belongs to league if provided
    if (validated.season_id) {
      const season = db.prepare('SELECT id, league_id FROM seasons WHERE id = ?').get(validated.season_id) as { id: number; league_id: number } | undefined;
      if (!season) return NextResponse.json({ error: 'Temporada não encontrada' }, { status: 400 });
      if (season.league_id !== validated.league_id) return NextResponse.json({ error: 'Temporada não pertence a esta liga' }, { status: 400 });
    }

    const tiebreakersJson = validated.tiebreakers
      ? JSON.stringify(validated.tiebreakers)
      : '["points","wins","goal_difference","goals_for"]';

    const result = db.prepare(`
      INSERT INTO competitions (name, league_id, sport_id, season_id, category, age_range, regulations, logo_url, format_type, max_teams, points_win, points_draw, points_loss, tiebreakers, start_date, end_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      validated.name.trim(),
      validated.league_id,
      validated.sport_id || null,
      validated.season_id || null,
      validated.category || null,
      validated.age_range || null,
      validated.regulations || null,
      validated.logo_url || null,
      validated.format_type,
      validated.max_teams || null,
      validated.points_win,
      validated.points_draw,
      validated.points_loss,
      tiebreakersJson,
      validated.start_date || null,
      validated.end_date || null
    );

    const competitionId = Number(result.lastInsertRowid);
    const competition = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId) as Competition;

    logAudit(user.id, 'CREATE_COMPETITION', 'competition', competitionId, `Created competition: ${competition.name} in league ${validated.league_id}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({ competition }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error creating competition:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}