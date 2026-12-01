import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const athleteSchema = z.object({
  team_id: z.number().int().positive('Equipe é obrigatória'),
  full_name: z.string().min(1, 'Nome é obrigatório'),
  nickname: z.string().optional().nullable(),
  position: z.string().min(1, 'Posição é obrigatória'),
  jersey_number: z.number().int().min(0).max(99).optional().nullable(),
  preferred_foot: z.enum(['direito', 'esquerdo', 'ambos']).optional().nullable(),
  date_of_birth: z.string().optional().nullable(),
  height_cm: z.number().int().min(50).max(250).optional().nullable(),
  weight_kg: z.number().min(20).max(200).optional().nullable(),
  status: z.enum(['ativo', 'lesionado', 'suspenso', 'transferencia', 'aposentado']).default('ativo'),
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
      `SELECT a.*, t.name as team_name, l.name as league_name
       FROM athletes a
       JOIN teams t ON a.team_id = t.id
       JOIN leagues l ON t.league_id = l.id
       ORDER BY a.full_name`,
      []
    );
  } else {
    const leagueResult = await dbExec('SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
    const league = leagueResult.rows[0] as Record<string, unknown> | undefined;
    if (!league) {
      return NextResponse.json([]);
    }
    result = await dbExec(
      `SELECT a.*, t.name as team_name
       FROM athletes a
       JOIN teams t ON a.team_id = t.id
       WHERE t.league_id = ?
       ORDER BY a.full_name`,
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
    const parsed = athleteSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const data = parsed.data;

    // Verify team belongs to admin's league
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
      `INSERT INTO athletes (team_id, full_name, nickname, position, jersey_number, preferred_foot, date_of_birth, height_cm, weight_kg, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.team_id,
        data.full_name,
        data.nickname ?? null,
        data.position,
        data.jersey_number ?? null,
        data.preferred_foot ?? null,
        data.date_of_birth ?? null,
        data.height_cm ?? null,
        data.weight_kg ?? null,
        data.status,
      ]
    );

    const athleteId = Number(result.lastInsertRowid ?? 0);
    await logAudit(user.id, 'CREATE_ATHLETE', 'athlete', athleteId, `Created athlete: ${data.full_name}`);

    const newAthlete = await dbExec('SELECT * FROM athletes WHERE id = ?', [athleteId]);
    return NextResponse.json(newAthlete.rows[0], { status: 201 });
  } catch (error) {
    console.error('Create athlete error:', error);
    return NextResponse.json({ error: 'Erro ao criar atleta' }, { status: 500 });
  }
}