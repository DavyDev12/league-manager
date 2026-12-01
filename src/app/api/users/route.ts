import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser, createUser, listAllUsers } from '@/lib/auth';
import { initDatabase } from '@/lib/db';
import { z } from 'zod';

const createUserSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(8, 'Senha deve ter pelo menos 8 caracteres'),
  name: z.string().min(1, 'Nome é obrigatório'),
  role: z.enum(['superadmin', 'admin_liga']),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  await initDatabase();
  const users = await listAllUsers();

  // Remove password_hash from response
  const safeUsers = users.map(({ password_hash, ...rest }) => rest);
  return NextResponse.json(safeUsers);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    const newUser = await createUser(
      parsed.data.email,
      parsed.data.password,
      parsed.data.name,
      parsed.data.role,
      user.id
    );

    const { password_hash, ...safeUser } = newUser;
    return NextResponse.json(safeUser, { status: 201 });
  } catch (error) {
    console.error('Create user error:', error);
    return NextResponse.json({ error: 'Erro ao criar usuário' }, { status: 500 });
  }
}