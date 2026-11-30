import { NextRequest, NextResponse } from 'next/server';
import { getUserFromToken, findUserById, updateUserStatus, deleteUser, canManageUser } from '@/lib/auth';
import { logAudit } from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  const requester = getUserFromToken(token);
  if (!requester) {
    return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
  }

  const userId = parseInt(params.id);
  if (isNaN(userId)) {
    return NextResponse.json({ error: 'ID inválido' }, { status: 400 });
  }

  if (!canManageUser(requester, userId)) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
  }

  const user = findUserById(userId);
  if (!user) {
    return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
  }

  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
      created_at: user.created_at,
    },
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  const requester = getUserFromToken(token);
  if (!requester) {
    return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
  }

  const userId = parseInt(params.id);
  if (isNaN(userId)) {
    return NextResponse.json({ error: 'ID inválido' }, { status: 400 });
  }

  if (!canManageUser(requester, userId)) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { status } = body;

    if (status && !['active', 'suspended'].includes(status)) {
      return NextResponse.json({ error: 'Status inválido' }, { status: 400 });
    }

    if (status) {
      const updated = updateUserStatus(userId, status, requester.id);
      if (!updated) {
        return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
      }
    }

    const user = findUserById(userId);
    return NextResponse.json({
      user: {
        id: user!.id,
        email: user!.email,
        name: user!.name,
        role: user!.role,
        status: user!.status,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  const requester = getUserFromToken(token);
  if (!requester) {
    return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
  }

  const userId = parseInt(params.id);
  if (isNaN(userId)) {
    return NextResponse.json({ error: 'ID inválido' }, { status: 400 });
  }

  // Cannot delete yourself
  if (userId === requester.id) {
    return NextResponse.json({ error: 'Não é possível excluir sua própria conta' }, { status: 400 });
  }

  if (!canManageUser(requester, userId)) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
  }

  const deleted = deleteUser(userId, requester.id);
  if (!deleted) {
    return NextResponse.json({ error: 'Não foi possível excluir o usuário' }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}