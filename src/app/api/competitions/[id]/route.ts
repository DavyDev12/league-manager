import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Competition, type CompetitionGroup, type TeamRegistration, type AthleteRegistration } from '@/lib/db';

const updateCompetitionSchema = z.object({
  name: z.string().min(2).optional(),
  sport_id: z.number().int().positive().optional().nullable(),
  season_id: z.number().int().positive().optional().nullable(),
  category: z.string().optional().nullable(),
  age_range: z.string().optional().nullable(),
  regulations: z.string().optional().nullable(),
  logo_url: z.string().url().optional().nullable(),
  format_type: z.enum(['round_robin', 'groups_knockout', 'knockout', 'double_knockout', 'friendly']).optional(),
  max_teams: z.number().int().positive().optional().nullable(),
  points_win: z.number().int().min(0).optional(),
  points_draw: z.number().int().min(0).optional(),
  points_loss: z.number().int().min(0).optional(),
  tiebreakers: z.array(z.string()).optional(),
  status: z.enum(['planning', 'registrations_open', 'registrations_closed', 'ongoing', 'finished', 'cancelled']).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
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
  const competition = db.prepare(`
    SELECT c.*, l.name as league_name, s.name as season_name, sp.name as sport_name
    FROM competitions c
    LEFT JOIN leagues l ON l.id = c.league_id
    LEFT JOIN seasons s ON s.id = c.season_id
    LEFT JOIN sports sp ON sp.id = c.sport_id
    WHERE c.id = ?
  `).get(competitionId) as (Competition & { league_name: string; season_name: string | null; sport_name: string | null }) | undefined;

  if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

  if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, competition.league_id)) {
    return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
  }

  // Groups
  const groups = db.prepare(`
    SELECT * FROM competition_groups WHERE competition_id = ? ORDER BY sort_order, name
  `).all(competitionId) as CompetitionGroup[];

  // Team registrations
  const teams = db.prepare(`
    SELECT tr.*, t.name as team_name, t.shield_url, cg.name as group_name
    FROM team_registrations tr
    JOIN teams t ON t.id = tr.team_id
    LEFT JOIN competition_groups cg ON cg.id = tr.group_id
    WHERE tr.competition_id = ?
    ORDER BY t.name
  `).all(competitionId) as Array<TeamRegistration & { team_name: string; shield_url: string | null; group_name: string | null }>;

  // Match count by status
  const matchStats = db.prepare(`
    SELECT status, COUNT(*) as count FROM matches WHERE competition_id = ? GROUP BY status
  `).all(competitionId) as Array<{ status: string; count: number }>;

  return NextResponse.json({ competition, groups, teams, matchStats });
}

export async function PATCH(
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
    const validated = updateCompetitionSchema.parse(body);

    const db = getDb();
    const existing = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId) as Competition | undefined;
    if (!existing) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

    if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, existing.league_id)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    // Build dynamic UPDATE
    const fields: string[] = [];
    const values: unknown[] = [];

    const fieldMap: Record<string, string> = {
      name: 'name', sport_id: 'sport_id', season_id: 'season_id',
      category: 'category', age_range: 'age_range', regulations: 'regulations',
      logo_url: 'logo_url', format_type: 'format_type', max_teams: 'max_teams',
      points_win: 'points_win', points_draw: 'points_draw', points_loss: 'points_loss',
      status: 'status', start_date: 'start_date', end_date: 'end_date',
    };

    for (const [key, col] of Object.entries(fieldMap)) {
      if (key in validated) {
        fields.push(`${col} = ?`);
        values.push((validated as Record<string, unknown>)[key]);
      }
    }

    if (validated.tiebreakers) {
      fields.push('tiebreakers = ?');
      values.push(JSON.stringify(validated.tiebreakers));
    }

    if (fields.length > 0) {
      fields.push('updated_at = CURRENT_TIMESTAMP');
      values.push(competitionId);
      db.prepare(`UPDATE competitions SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }

    const updated = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId) as Competition;

    logAudit(user.id, 'UPDATE_COMPETITION', 'competition', competitionId, `Updated competition: ${updated.name}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({ competition: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error updating competition:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}