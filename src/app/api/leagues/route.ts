import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec, logAudit } from '@/lib/db';
import { z } from 'zod';

const leagueSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  short_name: z.string().optional().nullable(),
  logo_url: z.string().url().optional().nullable(),
  description: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().default('Brasil'),
  contact_person: z.string().optional().nullable(),
  contact_phone: z.string().optional().nullable(),
  contact_email: z.string().email().optional().nullable(),
  responsible_user_id: z.number().int().positive().optional().nullable(),
  status: z.enum(['active', 'suspended', 'archived']).default('active'),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  await initDatabase();
  const result = await dbExec(
    `SELECT l.*, u.name as admin_name
     FROM leagues l
     LEFT JOIN users u ON l.responsible_user_id = u.id
     ORDER BY l.created_at DESC`,
    []
  );

  return NextResponse.json(result.rows);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'superadmin') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = leagueSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }

    await initDatabase();
    const data = parsed.data;

    const result = await dbExec(
      `INSERT INTO leagues (name, short_name, logo_url, description, city, state, country, contact_person, contact_phone, contact_email, responsible_user_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.short_name ?? null,
        data.logo_url ?? null,
        data.description ?? null,
        data.city ?? null,
        data.state ?? null,
        data.country,
        data.contact_person ?? null,
        data.contact_phone ?? null,
        data.contact_email ?? null,
        data.responsible_user_id ?? null,
        data.status,
      ]
    );

    const leagueId = Number(result.lastInsertRowid ?? 0);
    await logAudit(user.id, 'CREATE_LEAGUE', 'league', leagueId, `Created league: ${data.name}`);

    const newLeague = await dbExec('SELECT * FROM leagues WHERE id = ?', [leagueId]);
    return NextResponse.json(newLeague.rows[0], { status: 201 });
  } catch (error) {
    console.error('Create league error:', error);
    return NextResponse.json({ error: 'Erro ao criar liga' }, { status: 500 });
  }
}