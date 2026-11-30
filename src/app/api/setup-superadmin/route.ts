import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getDb, initDatabase } from '@/lib/db';

/**
 * ⚠️ ROTA DE EMERGÊNCIA - USE UMA VEZ E DELETE ESTE ARQUIVO APÓS CRIAR O SUPERADMIN
 *
 * Uso: acesse no navegador após o deploy:
 * https://seu-app.vercel.app/api/setup-superadmin?email=davycosta000@gmail.com&password=Lm@2024SecurePass!&name=Super+Administrador
 *
 * Após funcionar, DELETE este arquivo e faça novo deploy para remover o endpoint público.
 */
export async function GET(request: NextRequest) {
  try {
    await initDatabase();
    const db = getDb();

    const email = request.nextUrl.searchParams.get('email');
    const password = request.nextUrl.searchParams.get('password');
    const name = request.nextUrl.searchParams.get('name') || 'Super Administrador';

    if (!email || !password) {
      return NextResponse.json({
        error: 'Parâmetros obrigatórios: ?email=seu@email.com&password=SuaSenhaForte&name=Nome',
        usage: '/api/setup-superadmin?email=davycosta000@gmail.com&password=Lm@2024SecurePass!&name=Super+Administrador'
      }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json({ error: 'Senha deve ter pelo menos 8 caracteres' }, { status: 400 });
    }

    // Verifica se já existe superadmin
    const existing = await db.execute({
      sql: "SELECT id, email, role FROM users WHERE role = 'superadmin'",
      args: [],
    });

    if (existing.rows.length > 0) {
      return NextResponse.json({
        message: `Já existem ${existing.rows.length} superadmin(s) no sistema`,
        existing: existing.rows.map(r => ({ id: r.id, email: r.email })),
        hint: 'Se quiser trocar a senha, delete os superadmins existentes primeiro ou use UPDATE direto no banco'
      }, { status: 200 });
    }

    // Cria superadmin
    const hash = bcrypt.hashSync(password, 12);
    const result = await db.execute({
      sql: "INSERT INTO users (email, password_hash, name, role, status) VALUES (?, ?, ?, 'superadmin', 'active')",
      args: [email.toLowerCase().trim(), hash, name.trim()],
    });

    const userId = Number((result as any).lastInsertRowid);

    return NextResponse.json({
      success: true,
      message: `✅ Superadmin criado com sucesso!`,
      user: { id: userId, email: email.toLowerCase().trim(), name: name.trim(), role: 'superadmin' },
      warning: '⚠️ IMPORTANTE: Delete este arquivo (src/app/api/setup-superadmin/route.ts) e faça novo deploy para segurança!'
    });

  } catch (error) {
    return NextResponse.json({
      error: 'Erro ao criar superadmin',
      details: error instanceof Error ? error.message : String(error)
    }, { status: 500 });
  }
}