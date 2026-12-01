import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const sportSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/, 'Slug deve conter apenas letras minúsculas, números e hífens'),
  rules_config: z.string().optional().nullable(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  await initDatabase();
  const result = await dbExec('SELECT * FROM sports ORDER BY name', []);
  return NextResponse.json(result.rows);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = sportSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const data = parsed.data;

    const result = await dbExec(
      'INSERT INTO sports (name, slug, rules_config) VALUES (?, ?, ?)',
      [data.name, data.slug, data.rules_config ?? null]
    );

    const sportId = Number(result.lastInsertRowid ?? 0);
    await logAudit(user.id, 'CREATE_SPORT', 'sport', sportId, `Created sport: ${data.name}`);

    const newSport = await dbExec('SELECT * FROM sports WHERE id = ?', [sportId]);
    return NextResponse.json(newSport.rows[0], { status: 201 });
  } catch (error) {
    console.error('Create sport error:', error);
    return NextResponse.json({ error: 'Erro ao criar modalidade' }, { status: 500 });
  }
}