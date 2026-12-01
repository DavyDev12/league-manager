import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const leagueUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  short_name: z.string().optional().nullable(),
  logo_url: z.string().url().optional().nullable(),
  description: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().optional(),
  contact_person: z.string().optional().nullable(),
  contact_phone: z.string().optional().nullable(),
  contact_email: z.string().email().optional().nullable(),
  responsible_user_id: z.number().int().positive().optional().nullable(),
  status: z.enum(['active', 'suspended', 'archived']).optional(),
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
  const result = await dbExec('SELECT * FROM leagues WHERE id = ?', [Number(id)]);

  if (result.rows.length === 0) {
    return NextResponse.json({ error: 'Liga não encontrada' }, { status: 404 });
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
    const parsed = leagueUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const { id } = await params;
    const leagueId = Number(id);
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
    values.push(leagueId);

    await dbExec(`UPDATE leagues SET ${fields.join(', ')} WHERE id = ?`, values);
    await logAudit(user.id, 'UPDATE_LEAGUE', 'league', leagueId, `Updated league ${leagueId}`);

    const updated = await dbExec('SELECT * FROM leagues WHERE id = ?', [leagueId]);
    return NextResponse.json(updated.rows[0]);
  } catch (error) {
    console.error('Update league error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar liga' }, { status: 500 });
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
  const leagueId = Number(id);

  const result = await dbExec('DELETE FROM leagues WHERE id = ?', [leagueId]);

  if (!result.changes || result.changes === 0) {
    return NextResponse.json({ error: 'Liga não encontrada' }, { status: 404 });
  }

  await logAudit(user.id, 'DELETE_LEAGUE', 'league', leagueId, `Deleted league ${leagueId}`);
  return NextResponse.json({ success: true });
}