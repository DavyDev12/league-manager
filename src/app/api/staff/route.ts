import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const staffSchema = z.object({
  team_id: z.number().int().positive('Equipe é obrigatória'),
  full_name: z.string().min(1, 'Nome é obrigatório'),
  role: z.string().min(1, 'Cargo é obrigatório'),
  category: z.enum(['dirigente', 'comissao_tecnica']),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  status: z.enum(['active', 'inactive']).default('active'),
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
      `SELECT s.*, t.name as team_name, l.name as league_name
       FROM staff s
       JOIN teams t ON s.team_id = t.id
       JOIN leagues l ON t.league_id = l.id
       ORDER BY s.full_name`,
      []
    );
  } else {
    const leagueResult = await dbExec('SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
    const league = leagueResult.rows[0] as Record<string, unknown> | undefined;
    if (!league) {
      return NextResponse.json([]);
    }
    result = await dbExec(
      `SELECT s.*, t.name as team_name
       FROM staff s
       JOIN teams t ON s.team_id = t.id
       WHERE t.league_id = ?
       ORDER BY s.full_name`,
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
    const parsed = staffSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const data = parsed.data;

    const leagueResult = await dbExec('SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
    const league = leagueResult.rows[0] as Record<string, unknown> | undefined;
    if (!league) {
      return NextResponse.json({ error: 'Nenhuma liga vinculada' }, { status: 400 });
    }

    const teamCheck = await dbExec('SELECT id FROM teams WHERE id = ? AND league_id = ?', [data.team_id, league.id as number]);
    if (teamCheck.rows.length === 0) {
      return NextResponse.json({ error: 'Equipe não encontrada ou não pertence à sua liga' }, { status: 400 });
    }

    const result = await dbExec(
      `INSERT INTO staff (team_id, full_name, role, category, start_date, end_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [data.team_id, data.full_name, data.role, data.category, data.start_date ?? null, data.end_date ?? null, data.status]
    );

    const staffId = Number(result.lastInsertRowid ?? 0);
    await logAudit(user.id, 'CREATE_STAFF', 'staff', staffId, `Created staff: ${data.full_name}`);

    const newStaff = await dbExec('SELECT * FROM staff WHERE id = ?', [staffId]);
    return NextResponse.json(newStaff.rows[0], { status: 201 });
  } catch (error) {
    console.error('Create staff error:', error);
    return NextResponse.json({ error: 'Erro ao criar membro de staff' }, { status: 500 });
  }
}