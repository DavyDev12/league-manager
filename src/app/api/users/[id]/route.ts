import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser, updateUserStatus, deleteUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit, getUserById } from '@/lib/db';
import { z } from 'zod';

const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  role: z.enum(['superadmin', 'admin_liga']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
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
  const targetUser = await getUserById(Number(id));

  if (!targetUser) {
    return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
  }

  const { password_hash, ...safeUser } = targetUser;
  return NextResponse.json(safeUser);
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
    const parsed = updateUserSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const { id } = await params;
    const userId = Number(id);
    const data = parsed.data;

    // Handle status change separately for audit logging
    if (data.status) {
      const success = await updateUserStatus(userId, data.status, user.id);
      if (!success) {
        return NextResponse.json({ error: 'Falha ao atualizar status' }, { status: 400 });
      }
    }

    // Handle other fields
    const fields: string[] = [];
    const values: unknown[] = [];

    if (data.name !== undefined) {
      fields.push('name = ?');
      values.push(data.name.trim());
    }
    if (data.role !== undefined) {
      fields.push('role = ?');
      values.push(data.role);
    }

    if (fields.length > 0) {
      fields.push('updated_at = CURRENT_TIMESTAMP');
      values.push(userId);
      await dbExec(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
      await logAudit(user.id, 'UPDATE_USER', 'user', userId, `Updated user ${userId}`);
    }

    const updatedUser = await getUserById(userId);
    if (!updatedUser) {
      return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
    }

    const { password_hash, ...safeUser } = updatedUser;
    return NextResponse.json(safeUser);
  } catch (error) {
    console.error('Update user error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar usuário' }, { status: 500 });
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

  const { id } = await params;
  const userId = Number(id);

  // Prevent self-deletion
  if (userId === user.id) {
    return NextResponse.json({ error: 'Não é possível deletar sua própria conta' }, { status: 400 });
  }

  const success = await deleteUser(userId, user.id);

  if (!success) {
    return NextResponse.json(
      { error: 'Falha ao deletar usuário. Pode ser o último superadmin.' },
      { status: 400 }
    );
  }

  return NextResponse.json({ success: true });
}