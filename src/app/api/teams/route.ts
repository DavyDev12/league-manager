import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, paginate, userHasLeagueAccess, type Team, type TeamStatus } from '@/lib/db';

const createTeamSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  short_name: z.string().max(20).optional().nullable(),
  shield_url: z.string().url().optional().nullable(),
  league_id: z.number().int().positive('Liga é obrigatória'),
  city: z.string().optional().nullable(),
  neighborhood: z.string().optional().nullable(),
  founded_year: z.number().int().min(1900).max(2100).optional().nullable(),
  president_name: z.string().optional().nullable(),
  responsible_name: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  colors: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const url = request.nextUrl;
  const leagueId = parseInt(url.searchParams.get('league_id') || '0');
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
  const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get('pageSize') || '20')));
  const search = url.searchParams.get('search') || '';
  const status = url.searchParams.get('status') as TeamStatus | null;

  // Superadmin vê tudo; admin_liga só vê suas ligas
  let whereClauses: string[] = [];
  let params: unknown[] = [];

  if (user.role === 'admin_liga') {
    if (leagueId && !userHasLeagueAccess(user.id, leagueId)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }
    // Se não especificou league_id, mostrar todas as ligas do usuário
    if (!leagueId) {
      whereClauses.push(`t.league_id IN (SELECT league_id FROM league_users WHERE user_id = ?)`);
      params.push(user.id);
    } else {
      whereClauses.push('t.league_id = ?');
      params.push(leagueId);
    }
  } else {
    // superadmin
    if (leagueId) {
      whereClauses.push('t.league_id = ?');
      params.push(leagueId);
    }
  }

  if (search) {
    whereClauses.push('(t.name LIKE ? OR t.short_name LIKE ? OR t.city LIKE ?)');
    const s = `%${search}%`;
    params.push(s, s, s);
  }
  if (status) {
    whereClauses.push('t.status = ?');
    params.push(status);
  }

  const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const query = `SELECT t.*, l.name as league_name FROM teams t LEFT JOIN leagues l ON l.id = t.league_id ${where} ORDER BY t.name ASC`;
  const countQuery = `SELECT COUNT(*) as count FROM teams t ${where}`;

  const result = paginate<Team & { league_name: string }>(query, countQuery, params, page, pageSize);

  return NextResponse.json(result);
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  try {
    const body = await request.json();
    const validated = createTeamSchema.parse(body);

    // Verificar acesso à liga
    if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, validated.league_id)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    // Verificar se liga existe
    const db = getDb();
    const league = db.prepare('SELECT id, status FROM leagues WHERE id = ?').get(validated.league_id) as { id: number; status: string } | undefined;
    if (!league) return NextResponse.json({ error: 'Liga não encontrada' }, { status: 400 });
    if (league.status !== 'active') return NextResponse.json({ error: 'Liga não está ativa' }, { status: 400 });

    const result = db.prepare(`
      INSERT INTO teams (name, short_name, shield_url, league_id, city, neighborhood, founded_year, president_name, responsible_name, phone, email, colors, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      validated.name.trim(),
      validated.short_name?.trim() || null,
      validated.shield_url || null,
      validated.league_id,
      validated.city || null,
      validated.neighborhood || null,
      validated.founded_year || null,
      validated.president_name || null,
      validated.responsible_name || null,
      validated.phone || null,
      validated.email || null,
      validated.colors || null,
      validated.notes || null
    );

    const teamId = Number(result.lastInsertRowid);
    const team = db.prepare('SELECT * FROM teams WHERE id = ?').get(teamId) as Team;

    logAudit(user.id, 'CREATE_TEAM', 'team', teamId, `Created team: ${team.name} in league ${validated.league_id}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({ team }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error creating team:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}