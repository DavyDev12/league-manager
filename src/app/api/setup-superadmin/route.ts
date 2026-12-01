import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getDb, dbExec } from '@/lib/db';

/**
 * ⚠️ ROTA DE EMERGÊNCIA - USE UMA VEZ E DELETE ESTE ARQUIVO APÓS CRIAR O SUPERADMIN
 *
 * Uso: acesse no navegador após o deploy:
 * https://seu-app.vercel.app/api/setup-superadmin?email=davycosta000@gmail.com&password=Lm@2024SecurePass!&name=Super+Administrador
 *
 * Após funcionar, DELETE este arquivo e faça novo deploy para remover o endpoint público.
 */
export async function GET(request: NextRequest) {
  const errors: string[] = [];

  try {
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

    // Tenta criar tabela users se não existir (idempotente)
    try {
      await dbExec(
        `CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          name TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('superadmin', 'admin_liga')),
          status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
          last_login_at DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`,
        []
      );
    } catch (e) {
      errors.push(`CREATE TABLE failed: ${e instanceof Error ? e.message : String(e)}`);
    }

    // Verifica se já existe superadmin
    let existingRows: any[] = [];
    try {
      const existing = await dbExec(
        "SELECT id, email, role FROM users WHERE role = 'superadmin'",
        []
      );
      existingRows = existing.rows;
    } catch (e) {
      errors.push(`SELECT superadmin failed: ${e instanceof Error ? e.message : String(e)}`);
    }

    if (existingRows.length > 0) {
      return NextResponse.json({
        message: `Já existem ${existingRows.length} superadmin(s) no sistema`,
        existing: existingRows.map((r: any) => ({ id: r.id, email: r.email })),
        hint: 'Se quiser trocar a senha, delete os superadmins existentes primeiro ou use UPDATE direto no banco',
        warnings: errors.length > 0 ? errors : undefined
      }, { status: 200 });
    }

    // Cria superadmin
    const hash = bcrypt.hashSync(password, 12);
    const normalizedEmail = email.toLowerCase().trim();
    const trimmedName = name.trim();

    try {
      const result = await dbExec(
        "INSERT INTO users (email, password_hash, name, role, status) VALUES (?, ?, ?, 'superadmin', 'active')",
        [normalizedEmail, hash, trimmedName]
      );

      const userId = Number(result.lastInsertRowid ?? 0);

      return NextResponse.json({
        success: true,
        message: `✅ Superadmin criado com sucesso!`,
        user: { id: userId, email: normalizedEmail, name: trimmedName, role: 'superadmin' },
        warning: '⚠️ IMPORTANTE: Delete este arquivo (src/app/api/setup-superadmin/route.ts) e faça novo deploy para segurança!',
        warnings: errors.length > 0 ? errors : undefined
      });
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      return NextResponse.json({
        error: 'Falha ao inserir superadmin',
        details: errMsg,
        stack: e instanceof Error ? e.stack : undefined,
        previousErrors: errors
      }, { status: 500 });
    }

  } catch (error) {
    return NextResponse.json({
      error: 'Erro inesperado ao criar superadmin',
      details: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      previousErrors: errors
    }, { status: 500 });
  }
}