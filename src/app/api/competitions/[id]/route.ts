import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const competitionUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  season: z.string().min(1).optional(),
  format: z.enum(['pontos_corridos', 'mata_mata', 'hibrido']).optional(),
  status: z.enum(['planejamento', 'inscricoes_abertas', 'em_andamento', 'pausada', 'finalizada', 'cancelada']).optional(),
  regulations: z.string().optional().nullable(),
  points_win: z.number().int().min(0).optional(),
  points_draw: z.number().int().min(0).optional(),
  points_loss: z.number().int().min(0).optional(),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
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
  const result = await dbExec('SELECT * FROM competitions WHERE id = ?', [Number(id)]);

  if (result.rows.length === 0) {
    return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });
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
    const parsed = competitionUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const { id } = await params;
    const compId = Number(id);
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
    values.push(compId);

    await dbExec(`UPDATE competitions SET ${fields.join(', ')} WHERE id = ?`, values);
    await logAudit(user.id, 'UPDATE_COMPETITION', 'competition', compId, `Updated competition ${compId}`);

    const updated = await dbExec('SELECT * FROM competitions WHERE id = ?', [compId]);
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    console.error('Update competition error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar competição' }, { status: 500 });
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
  const compId = Number(id);

  const result = await dbExec('DELETE FROM competitions WHERE id = ?', [compId]);

  if (!result.changes || result.changes === 0) {
    return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });
  }

  await logAudit(user.id, 'DELETE_COMPETITION', 'competition', compId, `Deleted competition ${compId}`);
  return NextResponse.json({ success: true });
}