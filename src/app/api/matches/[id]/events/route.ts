import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Match, type MatchEvent, type MatchEventType } from '@/lib/db';

const createEventSchema = z.object({
  athlete_id: z.number().int().positive().optional().nullable(),
  team_id: z.number().int().positive('Equipe é obrigatória'),
  event_type: z.enum([
    'goal', 'own_goal', 'assist', 'yellow_card', 'red_card', 'second_yellow',
    'substitution_in', 'substitution_out', 'penalty_missed', 'penalty_scored',
  ]),
  minute: z.number().int().min(0).max(200).optional().nullable(),
  extra_minute: z.number().int().min(0).max(30).optional().nullable(),
  related_athlete_id: z.number().int().positive().optional().nullable(),
  details: z.string().optional().nullable(),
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
    SELECT m.*, c.league_id FROM matches m
    LEFT JOIN competitions c ON c.id = m.competition_id
    WHERE m.id = ?
  `).get(matchId) as (Match & { league_id: number }) | undefined;

  if (!match) return NextResponse.json({ error: 'Partida não encontrada' }, { status: 404 });

  if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, match.league_id)) {
    return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
  }

  const events = db.prepare(`
    SELECT me.*, a.name as athlete_name, ra.name as related_athlete_name, t.name as team_name
    FROM match_events me
    LEFT JOIN athletes a ON a.id = me.athlete_id
    LEFT JOIN athletes ra ON ra.id = me.related_athlete_id
    LEFT JOIN teams t ON t.id = me.team_id
    WHERE me.match_id = ?
    ORDER BY me.minute ASC, me.extra_minute ASC, me.id ASC
  `).all(matchId) as Array<MatchEvent & { athlete_name: string | null; related_athlete_name: string | null; team_name: string }>;

  return NextResponse.json({ events });
}

export async function POST(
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
    const validated = createEventSchema.parse(body);

    const db = getDb();
    const match = db.prepare(`
      SELECT m.*, c.league_id FROM matches m
      LEFT JOIN competitions c ON c.id = m.competition_id
      WHERE m.id = ?
    `).get(matchId) as (Match & { league_id: number }) | undefined;

    if (!match) return NextResponse.json({ error: 'Partida não encontrada' }, { status: 404 });

    if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, match.league_id)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    // Cannot add events to cancelled matches
    if (match.status === 'cancelled') {
      return NextResponse.json({ error: 'Não é possível adicionar eventos em partida cancelada' }, { status: 400 });
    }

    // Verify team is part of this match
    if (validated.team_id !== match.home_team_id && validated.team_id !== match.away_team_id) {
      return NextResponse.json({ error: 'Equipe não participa desta partida' }, { status: 400 });
    }

    // Verify athlete is registered in this competition for the specified team
    if (validated.athlete_id) {
      const reg = db.prepare(`
        SELECT ar.id FROM athlete_registrations ar
        JOIN team_registrations tr ON tr.id = ar.team_registration_id
        WHERE ar.athlete_id = ? AND tr.competition_id = ? AND tr.team_id = ? AND ar.status = 'active'
      `).get(validated.athlete_id, match.competition_id, validated.team_id) as { id: number } | undefined;

      if (!reg) {
        return NextResponse.json({ error: 'Atleta não está inscrito/eligível nesta competição para esta equipe' }, { status: 400 });
      }
    }

    // For substitution_in, related_athlete_id should be the player coming out
    if (validated.event_type === 'substitution_in' && !validated.related_athlete_id) {
      return NextResponse.json({ error: 'substitution_in requer related_athlete_id (jogador substituído)' }, { status: 400 });
    }
    if (validated.event_type === 'substitution_out' && !validated.related_athlete_id) {
      return NextResponse.json({ error: 'substitution_out requer related_athlete_id (jogador que entrou)' }, { status: 400 });
    }

    // For assist, related_athlete_id should be the goal scorer
    if (validated.event_type === 'assist' && !validated.related_athlete_id) {
      return NextResponse.json({ error: 'assist requer related_athlete_id (autor do gol)' }, { status: 400 });
    }

    // Verify related_athlete_id if provided
    if (validated.related_athlete_id) {
      const relatedReg = db.prepare(`
        SELECT ar.id FROM athlete_registrations ar
        JOIN team_registrations tr ON tr.id = ar.team_registration_id
        WHERE ar.athlete_id = ? AND tr.competition_id = ? AND tr.team_id = ? AND ar.status = 'active'
      `).get(validated.related_athlete_id, match.competition_id, validated.team_id) as { id: number } | undefined;

      if (!relatedReg) {
        return NextResponse.json({ error: 'Atleta relacionado não está inscrito/eligível nesta competição para esta equipe' }, { status: 400 });
      }
    }

    const result = db.prepare(`
      INSERT INTO match_events (match_id, athlete_id, team_id, event_type, minute, extra_minute, related_athlete_id, details)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      matchId,
      validated.athlete_id || null,
      validated.team_id,
      validated.event_type,
      validated.minute ?? null,
      validated.extra_minute ?? null,
      validated.related_athlete_id || null,
      validated.details || null
    );

    const eventId = Number(result.lastInsertRowid);
    const event = db.prepare(`
      SELECT me.*, a.name as athlete_name, ra.name as related_athlete_name, t.name as team_name
      FROM match_events me
      LEFT JOIN athletes a ON a.id = me.athlete_id
      LEFT JOIN athletes ra ON ra.id = me.related_athlete_id
      LEFT JOIN teams t ON t.id = me.team_id
      WHERE me.id = ?
    `).get(eventId) as MatchEvent & { athlete_name: string | null; related_athlete_name: string | null; team_name: string };

    logAudit(
      user.id,
      'CREATE_MATCH_EVENT',
      'match_event',
      eventId,
      `${validated.event_type} at min ${validated.minute ?? '?'} for team ${validated.team_id} in match ${matchId}`,
      request.headers.get('x-forwarded-for')
    );

    return NextResponse.json({ event }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error creating match event:', error);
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

  const matchId = parseInt(params.id);
  if (isNaN(matchId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  const eventId = parseInt(request.nextUrl.searchParams.get('event_id') || '0');
  if (!eventId) return NextResponse.json({ error: 'event_id é obrigatório' }, { status: 400 });

  const db = getDb();
  const match = db.prepare(`
    SELECT m.*, c.league_id FROM matches m
    LEFT JOIN competitions c ON c.id = m.competition_id
    WHERE m.id = ?
  `).get(matchId) as (Match & { league_id: number }) | undefined;

  if (!match) return NextResponse.json({ error: 'Partida não encontrada' }, { status: 404 });

  if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, match.league_id)) {
    return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
  }

  // Cannot delete events from confirmed matches without force flag
  if (match.confirmed_at && !request.nextUrl.searchParams.get('force')) {
    return NextResponse.json({ error: 'Súmula já confirmada. Adicione ?force=true para remover eventos.' }, { status: 400 });
  }

  // Verify event belongs to this match
  const event = db.prepare('SELECT * FROM match_events WHERE id = ? AND match_id = ?').get(eventId, matchId) as MatchEvent | undefined;
  if (!event) return NextResponse.json({ error: 'Evento não encontrado nesta partida' }, { status: 404 });

  db.prepare('DELETE FROM match_events WHERE id = ?').run(eventId);

  logAudit(user.id, 'DELETE_MATCH_EVENT', 'match_event', eventId, `Deleted ${event.event_type} from match ${matchId}`, request.headers.get('x-forwarded-for'));

  return NextResponse.json({ deleted: true });
}