import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Athlete, type AthleteHistory, type Transfer } from '@/lib/db';

const updateAthleteSchema = z.object({
  name: z.string().min(2).optional(),
  sport_name: z.string().optional().nullable(),
  photo_url: z.string().url().optional().nullable(),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  document: z.string().optional().nullable(),
  origin_city: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  team_id: z.number().int().positive().optional().nullable(),
  jersey_number: z.number().int().min(0).max(999).optional().nullable(),
  position: z.string().optional().nullable(),
  dominant_foot: z.enum(['left', 'right', 'both']).optional().nullable(),
  status: z.enum(['active', 'injured', 'suspended', 'free_agent', 'retired']).optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = await getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const athleteId = parseInt(params.id);
  if (isNaN(athleteId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  const db = getDb();
  const athleteResult = await db.execute({
    sql: `SELECT a.*, t.name as team_name, l.name as league_name
          FROM athletes a
          LEFT JOIN teams t ON t.id = a.team_id
          LEFT JOIN leagues l ON l.id = a.league_id
          WHERE a.id = ?`,
    args: [athleteId],
  });
  const athlete = athleteResult.rows[0] as unknown as (Athlete & { team_name: string | null; league_name: string }) | undefined;

  if (!athlete) return NextResponse.json({ error: 'Atleta não encontrado' }, { status: 404 });

  if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, athlete.league_id))) {
    return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
  }

  const historyResult = await db.execute({
    sql: `SELECT ah.*, t.name as team_name, c.name as competition_name
          FROM athlete_history ah
          LEFT JOIN teams t ON t.id = ah.team_id
          LEFT JOIN competitions c ON c.id = ah.competition_id
          WHERE ah.athlete_id = ?
          ORDER BY ah.start_date DESC`,
    args: [athleteId],
  });
  const history = historyResult.rows as unknown as Array<AthleteHistory & { team_name: string | null; competition_name: string | null }>;

  const transfersResult = await db.execute({
    sql: `SELECT tr.*, ft.name as from_team_name, tt.name as to_team_name, u.name as approved_by_name
          FROM transfers tr
          LEFT JOIN teams ft ON ft.id = tr.from_team_id
          LEFT JOIN teams tt ON tt.id = tr.to_team_id
          LEFT JOIN users u ON u.id = tr.approved_by
          WHERE tr.athlete_id = ?
          ORDER BY tr.transfer_date DESC`,
    args: [athleteId],
  });
  const transfers = transfersResult.rows as unknown as Array<Transfer & { from_team_name: string | null; to_team_name: string | null; approved_by_name: string | null }>;

  return NextResponse.json({ athlete, history, transfers });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = await getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const athleteId = parseInt(params.id);
  if (isNaN(athleteId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  try {
    const body = await request.json();
    const validated = updateAthleteSchema.parse(body);

    const db = getDb();

    const existingResult = await db.execute({ sql: 'SELECT * FROM athletes WHERE id = ?', args: [athleteId] });
    const existing = existingResult.rows[0] as unknown as Athlete | undefined;
    if (!existing) return NextResponse.json({ error: 'Atleta não encontrado' }, { status: 404 });

    if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, existing.league_id))) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    if ('team_id' in validated && validated.team_id !== existing.team_id) {
      if (validated.team_id) {
        const newTeamResult = await db.execute({ sql: 'SELECT id, league_id, status FROM teams WHERE id = ?', args: [validated.team_id] });
        const newTeam = newTeamResult.rows[0] as unknown as { id: number; league_id: number; status: string } | undefined;
        if (!newTeam) return NextResponse.json({ error: 'Equipe não encontrada' }, { status: 400 });
        if (newTeam.league_id !== existing.league_id) return NextResponse.json({ error: 'Equipe não pertence a esta liga' }, { status: 400 });
        if (newTeam.status !== 'active') return NextResponse.json({ error: 'Equipe não está ativa' }, { status: 400 });
      }

      if (existing.team_id) {
        await db.execute({
          sql: "UPDATE athlete_history SET end_date = date('now') WHERE athlete_id = ? AND team_id = ? AND end_date IS NULL",
          args: [athleteId, existing.team_id],
        });
      }

      if (validated.team_id) {
        await db.execute({
          sql: "INSERT INTO athlete_history (athlete_id, team_id, league_id, start_date, jersey_number, position) VALUES (?, ?, ?, date('now'), ?, ?)",
          args: [athleteId, validated.team_id, existing.league_id, validated.jersey_number ?? existing.jersey_number, validated.position || existing.position],
        });
      }

      await logAudit(user.id, 'ATHLETE_TEAM_CHANGE', 'athlete', athleteId, `Moved from team ${existing.team_id} to ${validated.team_id}`, request.headers.get('x-forwarded-for'));
    }

    if (validated.document && validated.document !== existing.document) {
      const dupResult = await db.execute({
        sql: 'SELECT id, name FROM athletes WHERE document = ? AND league_id = ? AND id != ?',
        args: [validated.document.trim(), existing.league_id, athleteId],
      });
      const dupDoc = dupResult.rows[0] as unknown as { id: number; name: string } | undefined;
      if (dupDoc) return NextResponse.json({ error: `Documento já cadastrado para: ${dupDoc.name}` }, { status: 409 });
    }
    if (validated.birth_date && validated.birth_date !== existing.birth_date) {
      const checkName = validated.name || existing.name;
      const dupResult = await db.execute({
        sql: 'SELECT id, name FROM athletes WHERE name = ? AND birth_date = ? AND league_id = ? AND id != ?',
        args: [checkName.trim(), validated.birth_date, existing.league_id, athleteId],
      });
      const dupNameBirth = dupResult.rows[0] as unknown as { id: number; name: string } | undefined;
      if (dupNameBirth) return NextResponse.json({ error: `Nome + data de nascimento já cadastrado para: ${dupNameBirth.name}` }, { status: 409 });
    }

    const fields: string[] = [];
    const values: unknown[] = [];

    const fieldMap: Record<string, string> = {
      name: 'name', sport_name: 'sport_name', photo_url: 'photo_url',
      birth_date: 'birth_date', document: 'document', origin_city: 'origin_city',
      phone: 'phone', team_id: 'team_id', jersey_number: 'jersey_number',
      position: 'position', dominant_foot: 'dominant_foot', status: 'status',
    };

    for (const [key, col] of Object.entries(fieldMap)) {
      if (key in validated) {
        fields.push(`${col} = ?`);
        values.push((validated as Record<string, unknown>)[key]);
      }
    }

    if (fields.length > 0) {
      fields.push('updated_at = CURRENT_TIMESTAMP');
      values.push(athleteId);
      await db.execute({ sql: `UPDATE athletes SET ${fields.join(', ')} WHERE id = ?`, args: values as any[] });
    }

    const updatedResult = await db.execute({ sql: 'SELECT * FROM athletes WHERE id = ?', args: [athleteId] });
    const updated = updatedResult.rows[0] as unknown as Athlete;

    await logAudit(user.id, 'UPDATE_ATHLETE', 'athlete', athleteId, `Updated athlete: ${updated.name}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({ athlete: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error updating athlete:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}