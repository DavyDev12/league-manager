import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const staffUpdateSchema = z.object({
  team_id: z.number().int().positive().optional(),
  full_name: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  category: z.enum(['dirigente', 'comissao_tecnica']).optional(),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  status: z.enum(['active', 'inactive']).optional(),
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
  const result = await dbExec('SELECT * FROM staff WHERE id = ?', [Number(id)]);

  if (result.rows.length === 0) {
    return NextResponse.json({ error: 'Staff não encontrado' }, { status: 404 });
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
    const parsed = staffUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const { id } = await params;
    const staffId = Number(id);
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
    values.push(staffId);

    await dbExec(`UPDATE staff SET ${fields.join(', ')} WHERE id = ?`, values);
    await logAudit(user.id, 'UPDATE_STAFF', 'staff', staffId, `Updated staff ${staffId}`);

    const updated = await dbExec('SELECT * FROM staff WHERE id = ?', [staffId]);
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    console.error('Update staff error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar staff' }, { status: 500 });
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
  const staffId = Number(id);

  const result = await dbExec('DELETE FROM staff WHERE id = ?', [staffId]);

  if (!result.changes || result.changes === 0) {
    return NextResponse.json({ error: 'Staff não encontrado' }, { status: 404 });
  }

  await logAudit(user.id, 'DELETE_STAFF', 'staff', staffId, `Deleted staff ${staffId}`);
  return NextResponse.json({ success: true });
}