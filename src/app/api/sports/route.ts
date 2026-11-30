import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, type Sport } from '@/lib/db';

const createSportSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  icon: z.string().optional().nullable(),
});

export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const db = getDb();
  const sports = db.prepare('SELECT * FROM sports ORDER BY name ASC').all() as Sport[];

  return NextResponse.json({ sports });
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
  if (user.role !== 'superadmin') return NextResponse.json({ error: 'Apenas superadministradores podem criar modalidades' }, { status: 403 });

  try {
    const body = await request.json();
    const validated = createSportSchema.parse(body);

    const db = getDb();

    // Verificar duplicidade
    const existing = db.prepare('SELECT id FROM sports WHERE name = ?').get(validated.name.trim()) as { id: number } | undefined;
    if (existing) return NextResponse.json({ error: 'Modalidade já cadastrada' }, { status: 409 });

    const result = db.prepare('INSERT INTO sports (name, icon) VALUES (?, ?)').run(
      validated.name.trim(),
      validated.icon || null
    );

    const sportId = Number(result.lastInsertRowid);
    const sport = db.prepare('SELECT * FROM sports WHERE id = ?').get(sportId) as Sport;

    logAudit(user.id, 'CREATE_SPORT', 'sport', sportId, `Created sport: ${sport.name}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({ sport }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error creating sport:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}