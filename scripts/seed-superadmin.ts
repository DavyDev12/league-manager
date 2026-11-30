/**
 * Script para criar/atualizar superadmin via linha de comando
 * Uso: npx tsx scripts/seed-superadmin.ts --email=seu@email.com --password=SuaSenhaForte
 *
 * ⚠️ NUNCA commite este arquivo com credenciais hardcoded
 * ⚠️ Use variáveis de ambiente ou argumentos de linha de comando
 */

import { createClient } from '@libsql/client';
import bcrypt from 'bcryptjs';

const args = process.argv.slice(2);
const emailArg = args.find(a => a.startsWith('--email='))?.split('=')[1];
const passwordArg = args.find(a => a.startsWith('--password='))?.split('=')[1];
const nameArg = args.find(a => a.startsWith('--name='))?.split('=')[1] || 'Super Administrador';

const email = emailArg || process.env.SUPERADMIN_EMAIL;
const password = passwordArg || process.env.SUPERADMIN_PASSWORD;

if (!email || !password) {
  console.error('❌ Erro: email e senha são obrigatórios');
  console.error('Uso: npx tsx scripts/seed-superadmin.ts --email=seu@email.com --password=SuaSenhaForte');
  console.error('Ou defina SUPERADMIN_EMAIL e SUPERADMIN_PASSWORD como variáveis de ambiente');
  process.exit(1);
}

if (password.length < 8) {
  console.error('❌ Erro: senha deve ter pelo menos 8 caracteres');
  process.exit(1);
}

const dbUrl = process.env.DATABASE_URL || 'file:./data/league.db';

async function main() {
  const db = createClient({ url: dbUrl });

  // Verifica se já existe superadmin com esse email
  const normalizedEmail = email!.toLowerCase().trim();
  const existing = await db.execute({
    sql: 'SELECT id, email, role FROM users WHERE email = ?',
    args: [normalizedEmail],
  });

  const hash = bcrypt.hashSync(password!, 12);

  if (existing.rows.length > 0) {
    // Atualiza usuário existente para superadmin
    await db.execute({
      sql: "UPDATE users SET role = 'superadmin', status = 'active', password_hash = ? WHERE email = ?",
      args: [hash, normalizedEmail],
    });
    console.log(`✅ Usuário ${email} atualizado para superadmin`);
  } else {
    // Cria novo superadmin
    const result = await db.execute({
      sql: "INSERT INTO users (email, password_hash, name, role, status) VALUES (?, ?, ?, 'superadmin', 'active')",
      args: [email.toLowerCase().trim(), hash, nameArg.trim()],
    });
    const userId = Number((result as any).lastInsertRowid);
    console.log(`✅ Superadmin criado: ${email} (ID: ${userId})`);
  }

  console.log('🔐 Faça login em /login com as credenciais fornecidas');
  process.exit(0);
}

main().catch(err => {
  console.error('❌ Erro:', err.message);
  process.exit(1);
});