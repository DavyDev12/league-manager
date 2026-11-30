import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, paginate, userHasLeagueAccess, type Athlete, type AthleteStatus } from '@/lib/db';

const createAthleteSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  sport_name: z.string().optional().nullable(),
  photo_url: z.string().url().optional().nullable(),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve ser YYYY-MM-DD').optional().nullable(),
  document: z.string().optional().nullable(),
  origin_city: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  team_id: z.number().int().positive().optional().nullable(),
  league_id: z.number().int().positive('Liga é obrigatória'),
  jersey_number: z.number().int().min(0).max(999).optional().nullable(),
  position: z.string().optional().nullable(),
  dominant_foot: z.enum(['left', 'right', 'both']).optional().nullable(),
});

export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const url = request.nextUrl;
  const leagueId = parseInt(url.searchParams.get('league_id') || '0');
  const teamId = parseInt(url.searchParams.get('team_id') || '0');
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
  const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get('pageSize') || '20')));
  const search = url.searchParams.get('search') || '';
  const status = url.searchParams.get('status') as AthleteStatus | null;
  const position = url.searchParams.get('position') || '';

  let whereClauses: string[] = [];
  let params: unknown[] = [];

  if (user.role === 'admin_liga') {
    if (leagueId && !userHasLeagueAccess(user.id, leagueId)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }
    if (!leagueId) {
      whereClauses.push(`a.league_id IN (SELECT league_id FROM league_users WHERE user_id = ?)`);
      params.push(user.id);
    } else {
      whereClauses.push('a.league_id = ?');
      params.push(leagueId);
    }
  } else {
    if (leagueId) {
      whereClauses.push('a.league_id = ?');
      params.push(leagueId);
    }
  }

  if (teamId) {
    whereClauses.push('a.team_id = ?');
    params.push(teamId);
  }
  if (search) {
    whereClauses.push('(a.name LIKE ? OR a.sport_name LIKE ? OR a.document LIKE ?)');
    const s = `%${search}%`;
    params.push(s, s, s);
  }
  if (status) {
    whereClauses.push('a.status = ?');
    params.push(status);
  }
  if (position) {
    whereClauses.push('a.position = ?');
    params.push(position);
  }

  const where = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const query = `SELECT a.*, t.name as team_name, l.name as league_name FROM athletes a LEFT JOIN teams t ON t.id = a.team_id LEFT JOIN leagues l ON l.id = a.league_id ${where} ORDER BY a.name ASC`;
  const countQuery = `SELECT COUNT(*) as count FROM athletes a ${where}`;

  const result = paginate<Athlete & { team_name: string | null; league_name: string }>(query, countQuery, params, page, pageSize);

  return NextResponse.json(result);
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  try {
    const body = await request.json();
    const validated = createAthleteSchema.parse(body);

    if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, validated.league_id)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    const db = getDb();

    // Verificar se liga existe e está ativa
    const league = db.prepare('SELECT id, status FROM leagues WHERE id = ?').get(validated.league_id) as { id: number; status: string } | undefined;
    if (!league) return NextResponse.json({ error: 'Liga não encontrada' }, { status: 400 });
    if (league.status !== 'active') return NextResponse.json({ error: 'Liga não está ativa' }, { status: 400 });

    // Verificar se equipe pertence à liga
    if (validated.team_id) {
      const team = db.prepare('SELECT id, league_id, status FROM teams WHERE id = ?').get(validated.team_id) as { id: number; league_id: number; status: string } | undefined;
      if (!team) return NextResponse.json({ error: 'Equipe não encontrada' }, { status: 400 });
      if (team.league_id !== validated.league_id) return NextResponse.json({ error: 'Equipe não pertence a esta liga' }, { status: 400 });
      if (team.status !== 'active') return NextResponse.json({ error: 'Equipe não está ativa' }, { status: 400 });
    }

    // Validação de duplicidade: mesmo nome + data de nascimento OU mesmo documento na mesma liga
    if (validated.document) {
      const dupDoc = db.prepare('SELECT id, name FROM athletes WHERE document = ? AND league_id = ?').get(validated.document.trim(), validated.league_id) as { id: number; name: string } | undefined;
      if (dupDoc) return NextResponse.json({ error: `Atleta com este documento já cadastrado: ${dupDoc.name}` }, { status: 409 });
    }
    if (validated.birth_date) {
      const dupNameBirth = db.prepare('SELECT id, name FROM athletes WHERE name = ? AND birth_date = ? AND league_id = ?').get(validated.name.trim(), validated.birth_date, validated.league_id) as { id: number; name: string } | undefined;
      if (dupNameBirth) return NextResponse.json({ error: `Atleta com mesmo nome e data de nascimento já cadastrado: ${dupNameBirth.name}` }, { status: 409 });
    }

    const result = db.prepare(`
      INSERT INTO athletes (name, sport_name, photo_url, birth_date, document, origin_city, phone, team_id, league_id, jersey_number, position, dominant_foot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      validated.name.trim(),
      validated.sport_name?.trim() || null,
      validated.photo_url || null,
      validated.birth_date || null,
      validated.document?.trim() || null,
      validated.origin_city || null,
      validated.phone || null,
      validated.team_id || null,
      validated.league_id,
      validated.jersey_number ?? null,
      validated.position || null,
      validated.dominant_foot || null
    );

    const athleteId = Number(result.lastInsertRowid);

    // Criar registro inicial no histórico se vinculado a equipe
    if (validated.team_id) {
      db.prepare(`
        INSERT INTO athlete_history (athlete_id, team_id, league_id, start_date, jersey_number, position)
        VALUES (?, ?, ?, date('now'), ?, ?)
      `).run(athleteId, validated.team_id, validated.league_id, validated.jersey_number ?? null, validated.position || null);
    }

    const athlete = db.prepare('SELECT * FROM athletes WHERE id = ?').get(athleteId) as Athlete;

    logAudit(user.id, 'CREATE_ATHLETE', 'athlete', athleteId, `Created athlete: ${athlete.name} in league ${validated.league_id}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({ athlete }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error('Error creating athlete:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}