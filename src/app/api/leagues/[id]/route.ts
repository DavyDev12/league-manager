import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, type League, type LeagueStatus } from '@/lib/db';

const updateLeagueSchema = z.object({
  name: z.string().min(2).optional(),
  short_name: z.string().max(20).optional().nullable(),
  logo_url: z.string().url().optional().nullable(),
  description: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional(),
  contact_person: z.string().optional().nullable(),
  contact_phone: z.string().optional().nullable(),
  contact_email: z.string().email().optional().nullable(),
  responsible_user_id: z.number().int().positive().optional().nullable(),
  status: z.enum(['active', 'suspended', 'archived']).optional(),
  sport_ids: z.array(z.number().int().positive()).optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
  if (user.role !== 'superadmin') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });

  const leagueId = parseInt(params.id);
  if (isNaN(leagueId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  const db = getDb();
  const league = db.prepare(`
    SELECT l.*, u.name as responsible_name
    FROM leagues l
    LEFT JOIN users u ON u.id = l.responsible_user_id
    WHERE l.id = ?
  `).get(leagueId) as (League & { responsible_name: string | null }) | undefined;

  if (!league) return NextResponse.json({ error: 'Liga não encontrada' }, { status: 404 });

  // Get associated sports
  const sports = db.prepare(`
    SELECT s.id, s.name, s.icon
    FROM sports s
    JOIN league_sports ls ON ls.sport_id = s.id
    WHERE ls.league_id = ?
  `).all(leagueId) as Array<{ id: number; name: string; icon: string | null }>;

  // Get admin users for this league
  const admins = db.prepare(`
    SELECT u.id, u.name, u.email, lu.role
    FROM users u
    JOIN league_users lu ON lu.user_id = u.id
    WHERE lu.league_id = ? AND u.status = 'active'
    ORDER BY u.name
  `).all(leagueId) as Array<{ id: number; name: string; email: string; role: string }>;

  return NextResponse.json({ league, sports, admins });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
  if (user.role !== 'superadmin') return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });

  const leagueId = parseInt(params.id);
  if (isNaN(leagueId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  try {
    const body = await request.json();
    const validated = updateLeagueSchema.parse(body);

    const db = getDb();

    // Check league exists
    const existing = db.prepare('SELECT * FROM leagues WHERE id = ?').get(leagueId) as League | undefined;
    if (!existing) return NextResponse.json({ error: 'Liga não encontrada' }, { status: 404 });

    // Validate responsible_user_id if changing
    if (validated.responsible_user_id !== undefined && validated.responsible_user_id !== null) {
      const targetUser = db.prepare("SELECT id, role, status FROM users WHERE id = ?").get(validated.responsible_user_id) as { id: number; role: string; status: string } | undefined;
      if (!targetUser) return NextResponse.json({ error: 'Usuário responsável não encontrado' }, { status: 400 });
      if (targetUser.role !== 'admin_liga') return NextResponse.json({ error: 'Usuário responsável deve ser admin_liga' }, { status: 400 });
      if (targetUser.status !== 'active') return NextResponse.json({ error: 'Usuário responsável está suspenso' }, { status: 400 });

      // Auto-assign as league admin if not already
      db.prepare("INSERT OR IGNORE INTO league_users (user_id, league_id, role) VALUES (?, ?, 'admin')")
        .run(validated.responsible_user_id, leagueId);
    }

    // Build dynamic UPDATE
    const fields: string[] = [];
    const values: unknown[] = [];

    const fieldMap: Record<string, string> = {
      name: 'name',
      short_name: 'short_name',
      logo_url: 'logo_url',
      description: 'description',
      city: 'city',
      state: 'state',
      country: 'country',
      contact_person: 'contact_person',
      contact_phone: 'contact_phone',
      contact_email: 'contact_email',
      responsible_user_id: 'responsible_user_id',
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
      values.push(leagueId);
      db.prepare(`UPDATE leagues SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }

    // Update sports association if provided
    if (validated.sport_ids !== undefined) {
      db.prepare('DELETE FROM league_sports WHERE league_id = ?').run(leagueId);
      const insertSport = db.prepare("INSERT INTO league_sports (league_id, sport_id) VALUES (?, ?)");
      for (const sportId of validated.sport_ids) {
        insertSport.run(leagueId, sportId);
      }
    }

    const updated = db.prepare('SELECT * FROM leagues WHERE id = ?').get(leagueId) as League;

    logAudit(user.id, 'UPDATE_LEAGUE', 'league', leagueId, `Updated league: ${updated.name}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({ league: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error updating league:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}