import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const athleteUpdateSchema = z.object({
  team_id: z.number().int().positive().optional(),
  full_name: z.string().min(1).optional(),
  nickname: z.string().optional().nullable(),
  position: z.string().min(1).optional(),
  jersey_number: z.number().int().min(0).max(99).optional().nullable(),
  preferred_foot: z.enum(['direito', 'esquerdo', 'ambos']).optional().nullable(),
  date_of_birth: z.string().optional().nullable(),
  height_cm: z.number().int().min(50).max(250).optional().nullable(),
  weight_kg: z.number().min(20).max(200).optional().nullable(),
  status: z.enum(['ativo', 'lesionado', 'suspenso', 'transferencia', 'aposentado']).optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  await initDatabase();
  const { id } = await params;
  const result = await dbExec('SELECT * FROM athletes WHERE id = ?', [Number(id)]);

  if (result.rows.length === 0) {
    return NextResponse.json({ error: 'Atleta não encontrado' }, { status: 404 });
  }

  return NextResponse.json(result.rows[0]);
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin_liga') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = athleteUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const { id } = await params;
    const athleteId = Number(id);
    const data = parsed.data;

    const fields: string[] = [];
    const values: unknown[] = [];

    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        fields.push(`${key} = ?`);
        values.push(value);
      }
    }

    if (fields.length === 0) {
      return NextResponse.json({ error: 'Nenhum campo para atualizar' }, { status: 400 });
    }

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(athleteId);

    await dbExec(`UPDATE athletes SET ${fields.join(', ')} WHERE id = ?`, values);
    await logAudit(user.id, 'UPDATE_ATHLETE', 'athlete', athleteId, `Updated athlete ${athleteId}`);

    const updated = await dbExec('SELECT * FROM athletes WHERE id = ?', [athleteId]);
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    console.error('Update athlete error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar atleta' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin_liga') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  await initDatabase();
  const { id } = await params;
  const athleteId = Number(id);

  const result = await dbExec('DELETE FROM athletes WHERE id = ?', [athleteId]);

  if (!result.changes || result.changes === 0) {
    return NextResponse.json({ error: 'Atleta não encontrado' }, { status: 404 });
  }

  await logAudit(user.id, 'DELETE_ATHLETE', 'athlete', athleteId, `Deleted athlete ${athleteId}`);
  return NextResponse.json({ success: true });
}