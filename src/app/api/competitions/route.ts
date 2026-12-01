import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const competitionSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  season: z.string().min(1, 'Temporada é obrigatória'),
  format: z.enum(['pontos_corridos', 'mata_mata', 'hibrido']),
  status: z.enum(['planejamento', 'inscricoes_abertas', 'em_andamento', 'pausada', 'finalizada', 'cancelada']).default('planejamento'),
  regulations: z.string().optional().nullable(),
  points_win: z.number().int().min(0).default(3),
  points_draw: z.number().int().min(0).default(1),
  points_loss: z.number().int().min(0).default(0),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  await initDatabase();

  let result;
  if (user.role === 'superadmin') {
    result = await dbExec(
      'SELECT c.*, l.name as league_name FROM competitions c JOIN leagues l ON c.league_id = l.id ORDER BY c.created_at DESC',
      []
    );
  } else {
    const leagueResult = await dbExec('SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
    const league = leagueResult.rows[0] as Record<string, unknown> | undefined;
    if (!league) {
      return NextResponse.json([]);
    }
    result = await dbExec(
      'SELECT * FROM competitions WHERE league_id = ? ORDER BY created_at DESC',
      [league.id as number]
    );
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
    const parsed = competitionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();

    const leagueResult = await dbExec('SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
    const league = leagueResult.rows[0] as Record<string, unknown> | undefined;
    if (!league) {
      return NextResponse.json({ error: 'Nenhuma liga vinculada' }, { status: 400 });
    }

    const data = parsed.data;
    const result = await dbExec(
      `INSERT INTO competitions (league_id, name, season, format, status, regulations, points_win, points_draw, points_loss, start_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        league.id as number,
        data.name,
        data.season,
        data.format,
        data.status,
        data.regulations ?? null,
        data.points_win,
        data.points_draw,
        data.points_loss,
        data.start_date ?? null,
        data.end_date ?? null,
      ]
    );

    const compId = Number(result.lastInsertRowid ?? 0);
    await logAudit(user.id, 'CREATE_COMPETITION', 'competition', compId, `Created competition: ${data.name}`);

    const newComp = await dbExec('SELECT * FROM competitions WHERE id = ?', [compId]);
    return NextResponse.json(newComp.rows[0], { status: 201 });
  } catch (error) {
    console.error('Create competition error:', error);
    return NextResponse.json({ error: 'Erro ao criar competição' }, { status: 500 });
  }
}