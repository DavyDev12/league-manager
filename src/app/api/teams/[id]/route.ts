import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Team, type Athlete, type Staff } from '@/lib/db';

const updateTeamSchema = z.object({
  name: z.string().min(2).optional(),
  short_name: z.string().max(20).optional().nullable(),
  shield_url: z.string().url().optional().nullable(),
  city: z.string().optional().nullable(),
  neighborhood: z.string().optional().nullable(),
  founded_year: z.number().int().min(1900).max(2100).optional().nullable(),
  president_name: z.string().optional().nullable(),
  responsible_name: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  colors: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(['active', 'suspended', 'archived']).optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const teamId = parseInt(params.id);
  if (isNaN(teamId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  const db = getDb();
  const team = db.prepare(`
    SELECT t.*, l.name as league_name
    FROM teams t
    LEFT JOIN leagues l ON l.id = t.league_id
    WHERE t.id = ?
  `).get(teamId) as (Team & { league_name: string }) | undefined;

  if (!team) return NextResponse.json({ error: 'Equipe não encontrada' }, { status: 404 });

  // Verificar acesso à liga
  if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, team.league_id)) {
    return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
  }

  // Atletas vinculados
  const athletes = db.prepare(`
    SELECT id, name, sport_name, photo_url, jersey_number, position, status
    FROM athletes
    WHERE team_id = ?
    ORDER BY jersey_number ASC, name ASC
  `).all(teamId) as Pick<Athlete, 'id' | 'name' | 'sport_name' | 'photo_url' | 'jersey_number' | 'position' | 'status'>[];

  // Staff vinculado
  const staff = db.prepare(`
    SELECT id, name, category, role, start_date, end_date, status
    FROM staff
    WHERE team_id = ?
    ORDER BY category, role, name
  `).all(teamId) as Pick<Staff, 'id' | 'name' | 'category' | 'role' | 'start_date' | 'end_date' | 'status'>[];

  // Competições disputadas
  const competitions = db.prepare(`
    SELECT DISTINCT c.id, c.name, c.season, c.status
    FROM competitions c
    JOIN matches m ON m.competition_id = c.id
    WHERE (m.home_team_id = ? OR m.away_team_id = ?)
    ORDER BY c.start_date DESC
    LIMIT 20
  `).all(teamId, teamId) as Array<{ id: number; name: string; season: string | null; status: string }>;

  return NextResponse.json({ team, athletes, staff, competitions });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const teamId = parseInt(params.id);
  if (isNaN(teamId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  try {
    const body = await request.json();
    const validated = updateTeamSchema.parse(body);

    const db = getDb();

    // Check team exists and verify access
    const existing = db.prepare('SELECT * FROM teams WHERE id = ?').get(teamId) as Team | undefined;
    if (!existing) return NextResponse.json({ error: 'Equipe não encontrada' }, { status: 404 });

    if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, existing.league_id)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    // Build dynamic UPDATE
    const fields: string[] = [];
    const values: unknown[] = [];

    const fieldMap: Record<string, string> = {
      name: 'name',
      short_name: 'short_name',
      shield_url: 'shield_url',
      city: 'city',
      neighborhood: 'neighborhood',
      founded_year: 'founded_year',
      president_name: 'president_name',
      responsible_name: 'responsible_name',
      phone: 'phone',
      email: 'email',
      colors: 'colors',
      notes: 'notes',
      status: 'status',
    };

    for (const [key, col] of Object.entries(fieldMap)) {
      if (key in validated) {
        fields.push(`${col} = ?`);
        values.push((validated as Record<string, unknown>)[key]);
      }
    }

    if (fields.length > 0) {
      fields.push('updated_at = CURRENT_TIMESTAMP');
      values.push(teamId);
      db.prepare(`UPDATE teams SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }

    const updated = db.prepare('SELECT * FROM teams WHERE id = ?').get(teamId) as Team;

    logAudit(user.id, 'UPDATE_TEAM', 'team', teamId, `Updated team: ${updated.name}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({ team: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error updating team:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}