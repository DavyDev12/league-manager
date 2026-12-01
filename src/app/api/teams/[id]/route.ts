import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const teamUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  short_name: z.string().optional().nullable(),
  logo_url: z.string().url().optional().nullable(),
  city: z.string().optional().nullable(),
  founded_year: z.number().int().min(1800).max(2100).optional().nullable(),
  status: z.enum(['active', 'inactive', 'suspended']).optional(),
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
  const result = await dbExec('SELECT * FROM teams WHERE id = ?', [Number(id)]);

  if (result.rows.length === 0) {
    return NextResponse.json({ error: 'Equipe não encontrada' }, { status: 404 });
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
    const parsed = teamUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const { id } = await params;
    const teamId = Number(id);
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
    values.push(teamId);

    await dbExec(`UPDATE teams SET ${fields.join(', ')} WHERE id = ?`, values);
    await logAudit(user.id, 'UPDATE_TEAM', 'team', teamId, `Updated team ${teamId}`);

    const updated = await dbExec('SELECT * FROM teams WHERE id = ?', [teamId]);
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    console.error('Update team error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar equipe' }, { status: 500 });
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
  const teamId = Number(id);

  const result = await dbExec('DELETE FROM teams WHERE id = ?', [teamId]);

  if (!result.changes || result.changes === 0) {
    return NextResponse.json({ error: 'Equipe não encontrada' }, { status: 404 });
  }

  await logAudit(user.id, 'DELETE_TEAM', 'team', teamId, `Deleted team ${teamId}`);
  return NextResponse.json({ success: true });
}