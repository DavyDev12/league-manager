import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const teamSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  short_name: z.string().optional().nullable(),
  logo_url: z.string().url().optional().nullable(),
  city: z.string().optional().nullable(),
  founded_year: z.number().int().min(1800).max(2100).optional().nullable(),
  status: z.enum(['active', 'inactive', 'suspended']).default('active'),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  await initDatabase();

  let result;
  if (user.role === 'superadmin') {
    result = await dbExec('SELECT t.*, l.name as league_name FROM teams t JOIN leagues l ON t.league_id = l.id ORDER BY t.name', []);
  } else {
    const leagueResult = await dbExec('SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
    const league = leagueResult.rows[0] as Record<string, unknown> | undefined;
    if (!league) {
      return NextResponse.json([]);
    }
    result = await dbExec('SELECT * FROM teams WHERE league_id = ? ORDER BY name', [league.id as number]);
  }

  return NextResponse.json(result.rows);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin_liga') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = teamSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();

    // Get admin's league
    const leagueResult = await dbExec('SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
    const league = leagueResult.rows[0] as Record<string, unknown> | undefined;
    if (!league) {
      return NextResponse.json({ error: 'Nenhuma liga vinculada' }, { status: 400 });
    }

    const data = parsed.data;
    const result = await dbExec(
      `INSERT INTO teams (league_id, name, short_name, logo_url, city, founded_year, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [league.id as number, data.name, data.short_name ?? null, data.logo_url ?? null, data.city ?? null, data.founded_year ?? null, data.status]
    );

    const teamId = Number(result.lastInsertRowid ?? 0);
    await logAudit(user.id, 'CREATE_TEAM', 'team', teamId, `Created team: ${data.name}`);

    const newTeam = await dbExec('SELECT * FROM teams WHERE id = ?', [teamId]);
    return NextResponse.json(newTeam.rows[0], { status: 201 });
  } catch (error) {
    console.error('Create team error:', error);
    return NextResponse.json({ error: 'Erro ao criar equipe' }, { status: 500 });
  }
}