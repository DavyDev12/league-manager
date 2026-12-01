import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const sportUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  slug: z.string().regex(/^[a-z0-9-]+$/).optional(),
  rules_config: z.string().optional().nullable(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  await initDatabase();
  const { id } = await params;
  const result = await dbExec('SELECT * FROM sports WHERE id = ?', [Number(id)]);

  if (result.rows.length === 0) {
    return NextResponse.json({ error: 'Modalidade não encontrada' }, { status: 404 });
  }

  return NextResponse.json(result.rows[0]);
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = sportUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const { id } = await params;
    const sportId = Number(id);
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

    values.push(sportId);
    await dbExec(`UPDATE sports SET ${fields.join(', ')} WHERE id = ?`, values);
    await logAudit(user.id, 'UPDATE_SPORT', 'sport', sportId, `Updated sport ${sportId}`);

    const updated = await dbExec('SELECT * FROM sports WHERE id = ?', [sportId]);
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    console.error('Update sport error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar modalidade' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  await initDatabase();
  const { id } = await params;
  const sportId = Number(id);

  const result = await dbExec('DELETE FROM sports WHERE id = ?', [sportId]);

  if (!result.changes || result.changes === 0) {
    return NextResponse.json({ error: 'Modalidade não encontrada' }, { status: 404 });
  }

  await logAudit(user.id, 'DELETE_SPORT', 'sport', sportId, `Deleted sport ${sportId}`);
  return NextResponse.json({ success: true });
}