import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Match, type MatchEvent, type Competition } from '@/lib/db';

const updateMatchSchema = z.object({
  match_date: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/).optional(),
  venue: z.string().optional().nullable(),
  referees: z.string().optional().nullable(),
  round: z.number().int().min(1).optional().nullable(),
  status: z.enum(['scheduled', 'confirmed', 'in_progress', 'halftime', 'finished', 'postponed', 'cancelled', 'suspended']).optional(),
  home_score: z.number().int().min(0).optional().nullable(),
  away_score: z.number().int().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const confirmResultSchema = z.object({
  home_score: z.number().int().min(0),
  away_score: z.number().int().min(0),
  notes: z.string().optional().nullable(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const matchId = parseInt(params.id);
  if (isNaN(matchId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  const db = getDb();
  const match = db.prepare(`
    SELECT m.*, ht.name as home_team_name, ht.shield_url as home_shield, at.name as away_team_name, at.shield_url as away_shield,
           cg.name as group_name, c.name as competition_name, c.league_id
    FROM matches m
    LEFT JOIN teams ht ON ht.id = m.home_team_id
    LEFT JOIN teams at ON at.id = m.away_team_id
    LEFT JOIN competition_groups cg ON cg.id = m.group_id
    LEFT JOIN competitions c ON c.id = m.competition_id
    WHERE m.id = ?
  `).get(matchId) as (Match & { home_team_name: string; home_shield: string | null; away_team_name: string; away_shield: string | null; group_name: string | null; competition_name: string; league_id: number }) | undefined;

  if (!match) return NextResponse.json({ error: 'Partida não encontrada' }, { status: 404 });

  if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, match.league_id)) {
    return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
  }

  // Events
  const events = db.prepare(`
    SELECT me.*, a.name as athlete_name, ra.name as related_athlete_name, t.name as team_name
    FROM match_events me
    LEFT JOIN athletes a ON a.id = me.athlete_id
    LEFT JOIN athletes ra ON ra.id = me.related_athlete_id
    LEFT JOIN teams t ON t.id = me.team_id
    WHERE me.match_id = ?
    ORDER BY me.minute ASC, me.extra_minute ASC, me.id ASC
  `).all(matchId) as Array<MatchEvent & { athlete_name: string | null; related_athlete_name: string | null; team_name: string }>;

  // Registered athletes for both teams in this competition
  const homeAthletes = db.prepare(`
    SELECT ar.*, a.name as athlete_name, a.photo_url
    FROM athlete_registrations ar
    JOIN athletes a ON a.id = ar.athlete_id
    JOIN team_registrations tr ON tr.id = ar.team_registration_id
    WHERE tr.competition_id = ? AND tr.team_id = ? AND ar.status = 'active'
    ORDER BY ar.jersey_number ASC, a.name ASC
  `).all(match.competition_id, match.home_team_id) as Array<{ athlete_id: number; jersey_number: number | null; position: string | null; athlete_name: string; photo_url: string | null }>;

  const awayAthletes = db.prepare(`
    SELECT ar.*, a.name as athlete_name, a.photo_url
    FROM athlete_registrations ar
    JOIN athletes a ON a.id = ar.athlete_id
    JOIN team_registrations tr ON tr.id = ar.team_registration_id
    WHERE tr.competition_id = ? AND tr.team_id = ? AND ar.status = 'active'
    ORDER BY ar.jersey_number ASC, a.name ASC
  `).all(match.competition_id, match.away_team_id) as Array<{ athlete_id: number; jersey_number: number | null; position: string | null; athlete_name: string; photo_url: string | null }>;

  return NextResponse.json({ match, events, homeAthletes, awayAthletes });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const matchId = parseInt(params.id);
  if (isNaN(matchId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  try {
    const body = await request.json();
    const db = getDb();

    const existing = db.prepare(`
      SELECT m.*, c.league_id FROM matches m
      LEFT JOIN competitions c ON c.id = m.competition_id
      WHERE m.id = ?
    `).get(matchId) as (Match & { league_id: number }) | undefined;

    if (!existing) return NextResponse.json({ error: 'Partida não encontrada' }, { status: 404 });

    if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, existing.league_id)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    // Check if confirming result
    const isConfirmation = 'home_score' in body && 'away_score' in body && body.status === 'finished';

    if (isConfirmation) {
      const validated = confirmResultSchema.parse(body);

      // Cannot re-confirm already confirmed match without explicit override
      if (existing.confirmed_at && !body.force_reconfirm) {
        return NextResponse.json({ error: 'Súmula já confirmada. Use force_reconfirm para alterar.' }, { status: 400 });
      }

      db.prepare(`
        UPDATE matches SET home_score = ?, away_score = ?, status = 'finished', confirmed_at = CURRENT_TIMESTAMP, confirmed_by = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(validated.home_score, validated.away_score, user.id, validated.notes || existing.notes, matchId);

      logAudit(user.id, 'CONFIRM_MATCH_RESULT', 'match', matchId, `Confirmed: ${validated.home_score}x${validated.away_score}`, request.headers.get('x-forwarded-for'));
    } else {
      const validated = updateMatchSchema.parse(body);

      // Build dynamic UPDATE
      const fields: string[] = [];
      const values: unknown[] = [];

      const fieldMap: Record<string, string> = {
        match_date: 'match_date', venue: 'venue', referees: 'referees',
        round: 'round', status: 'status', notes: 'notes',
      };

      for (const [key, col] of Object.entries(fieldMap)) {
        if (key in validated) {
          fields.push(`${col} = ?`);
          values.push((validated as Record<string, unknown>)[key]);
        }
      }

      // Allow score update only if not yet confirmed or if status is being set to finished
      if ('home_score' in validated) {
        fields.push('home_score = ?');
        values.push(validated.home_score);
      }
      if ('away_score' in validated) {
        fields.push('away_score = ?');
        values.push(validated.away_score);
      }

      if (fields.length > 0) {
        fields.push('updated_at = CURRENT_TIMESTAMP');
        values.push(matchId);
        db.prepare(`UPDATE matches SET ${fields.join(', ')} WHERE id = ?`).run(...values);
      }

      logAudit(user.id, 'UPDATE_MATCH', 'match', matchId, `Updated match fields`, request.headers.get('x-forwarded-for'));
    }

    const updated = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId) as Match;
    return NextResponse.json({ match: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error updating match:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}