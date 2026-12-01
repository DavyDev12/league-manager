import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const transferSchema = z.object({
  athlete_id: z.number().int().positive('Atleta é obrigatório'),
  from_team_id: z.number().int().positive('Equipe de origem é obrigatória'),
  to_team_id: z.number().int().positive('Equipe de destino é obrigatória'),
  transfer_date: z.string().min(1, 'Data é obrigatória'),
  type: z.enum(['definitiva', 'emprestimo', 'livre']),
  fee: z.number().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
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
      `SELECT tr.*, a.full_name as athlete_name,
        ft.name as from_team_name, tt.name as to_team_name,
        u.name as approved_by_name
       FROM transfers tr
       JOIN athletes a ON tr.athlete_id = a.id
       JOIN teams ft ON tr.from_team_id = ft.id
       JOIN teams tt ON tr.to_team_id = tt.id
       LEFT JOIN users u ON tr.approved_by = u.id
       ORDER BY tr.created_at DESC`,
      []
    );
  } else {
    const leagueResult = await dbExec('SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
    const league = leagueResult.rows[0] as Record<string, unknown> | undefined;
    if (!league) {
      return NextResponse.json([]);
    }
    result = await dbExec(
      `SELECT tr.*, a.full_name as athlete_name,
        ft.name as from_team_name, tt.name as to_team_name,
        u.name as approved_by_name
       FROM transfers tr
       JOIN athletes a ON tr.athlete_id = a.id
       JOIN teams ft ON tr.from_team_id = ft.id
       JOIN teams tt ON tr.to_team_id = tt.id
       LEFT JOIN users u ON tr.approved_by = u.id
       WHERE ft.league_id = ? OR tt.league_id = ?
       ORDER BY tr.created_at DESC`,
      [league.id as number, league.id as number]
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
    const parsed = transferSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const data = parsed.data;

    if (data.from_team_id === data.to_team_id) {
      return NextResponse.json({ error: 'Equipes de origem e destino devem ser diferentes' }, { status: 400 });
    }

    const result = await dbExec(
      `INSERT INTO transfers (athlete_id, from_team_id, to_team_id, transfer_date, type, fee, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pendente')`,
      [data.athlete_id, data.from_team_id, data.to_team_id, data.transfer_date, data.type, data.fee ?? null, data.notes ?? null]
    );

    const transferId = Number(result.lastInsertRowid ?? 0);
    await logAudit(user.id, 'CREATE_TRANSFER', 'transfer', transferId, `Transfer request: athlete ${data.athlete_id}`);

    const newTransfer = await dbExec('SELECT * FROM transfers WHERE id = ?', [transferId]);
    return NextResponse.json(newTransfer.rows[0], { status: 201 });
  } catch (error) {
    console.error('Create transfer error:', error);
    return NextResponse.json({ error: 'Erro ao criar transferência' }, { status: 500 });
  }
}