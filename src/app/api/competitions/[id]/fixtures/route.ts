import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Competition, type TeamRegistration } from '@/lib/db';

const generateFixturesSchema = z.object({
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve ser YYYY-MM-DD'),
  round_interval_days: z.number().int().min(1).max(30).default(7),
});

function generateRoundRobin(teamIds: number[], startDate: string, intervalDays: number): Array<{ home_team_id: number; away_team_id: number; round: number; match_date: string }> {
  const matches: Array<{ home_team_id: number; away_team_id: number; round: number; match_date: string }> = [];
  const teams = [...teamIds];

  // If odd number of teams, add a bye placeholder (-1)
  if (teams.length % 2 !== 0) {
    teams.push(-1);
  }

  const numTeams = teams.length;
  const numRounds = numTeams - 1;
  const matchesPerRound = numTeams / 2;

  for (let round = 1; round <= numRounds; round++) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + (round - 1) * intervalDays);
    const dateStr = date.toISOString().split('T')[0];

    for (let i = 0; i < matchesPerRound; i++) {
      const home = teams[i];
      const away = teams[numTeams - 1 - i];

      // Skip bye matches
      if (home === -1 || away === -1) continue;

      matches.push({
        home_team_id: home,
        away_team_id: away,
        round,
        match_date: dateStr,
      });
    }

    // Rotate teams (keep first fixed, rotate rest)
    const last = teams.pop()!;
    teams.splice(1, 0, last);
  }

  return matches;
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const competitionId = parseInt(params.id);
  if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  try {
    const body = await request.json();
    const validated = generateFixturesSchema.parse(body);

    const db = getDb();
    const competition = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId) as Competition | undefined;
    if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

    if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, competition.league_id)) {
      return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
    }

    // Get approved team registrations
    const registrations = db.prepare(`
      SELECT tr.*, cg.name as group_name
      FROM team_registrations tr
      LEFT JOIN competition_groups cg ON cg.id = tr.group_id
      WHERE tr.competition_id = ? AND tr.status = 'approved'
      ORDER BY cg.sort_order, cg.name, tr.team_id
    `).all(competitionId) as Array<TeamRegistration & { group_name: string | null }>;

    if (registrations.length < 2) {
      return NextResponse.json({ error: 'É necessário pelo menos 2 equipes aprovadas para gerar confrontos' }, { status: 400 });
    }

    // Check if fixtures already exist
    const existingMatches = (db.prepare('SELECT COUNT(*) as c FROM matches WHERE competition_id = ?').get(competitionId) as { c: number }).c;
    if (existingMatches > 0) {
      return NextResponse.json({ error: `Já existem ${existingMatches} partidas cadastradas. Remova-as antes de gerar novos confrontos.` }, { status: 400 });
    }

    let generatedCount = 0;
    const insertMatch = db.prepare(`
      INSERT INTO matches (competition_id, group_id, phase, round, home_team_id, away_team_id, match_date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')
    `);

    const generateAndInsert = db.transaction(() => {
      if (competition.format_type === 'round_robin') {
        // Single table: all teams play each other
        const teamIds = registrations.map(r => r.team_id);
        const fixtures = generateRoundRobin(teamIds, validated.start_date, validated.round_interval_days);

        for (const fixture of fixtures) {
          insertMatch.run(competitionId, null, 'group', fixture.round, fixture.home_team_id, fixture.away_team_id, fixture.match_date);
          generatedCount++;
        }
      } else if (competition.format_type === 'groups_knockout') {
        // Group stage: generate round-robin within each group
        const groups = db.prepare('SELECT * FROM competition_groups WHERE competition_id = ? ORDER BY sort_order').all(competitionId) as Array<{ id: number; name: string }>;

        if (groups.length === 0) {
          throw new Error('Crie os grupos antes de gerar confrontos no formato grupos+mata-mata');
        }

        for (const group of groups) {
          const groupRegs = registrations.filter(r => r.group_id === group.id);
          if (groupRegs.length < 2) continue;

          const teamIds = groupRegs.map(r => r.team_id);
          const fixtures = generateRoundRobin(teamIds, validated.start_date, validated.round_interval_days);

          for (const fixture of fixtures) {
            insertMatch.run(competitionId, group.id, 'group', fixture.round, fixture.home_team_id, fixture.away_team_id, fixture.match_date);
            generatedCount++;
          }
        }
      } else if (competition.format_type === 'knockout') {
        // Simple knockout: pair teams sequentially
        const teamIds = registrations.map(r => r.team_id);
        if (teamIds.length < 2) throw new Error('Mínimo de 2 equipes para mata-mata');

        // Pad to power of 2 with byes
        let size = 2;
        while (size < teamIds.length) size *= 2;

        const date = new Date(validated.start_date);
        let round = 1;

        // First round only (subsequent rounds created manually after results)
        for (let i = 0; i < teamIds.length; i += 2) {
          if (i + 1 < teamIds.length) {
            insertMatch.run(competitionId, null, 'knockout', round, teamIds[i], teamIds[i + 1], date.toISOString().split('T')[0]);
            generatedCount++;
          }
        }
      } else if (competition.format_type === 'double_knockout') {
        // Home and away knockout
        const teamIds = registrations.map(r => r.team_id);
        const date = new Date(validated.start_date);

        for (let i = 0; i < teamIds.length; i += 2) {
          if (i + 1 < teamIds.length) {
            // Leg 1
            insertMatch.run(competitionId, null, 'knockout', 1, teamIds[i], teamIds[i + 1], date.toISOString().split('T')[0]);
            generatedCount++;

            // Leg 2 (swap home/away)
            const leg2Date = new Date(date);
            leg2Date.setDate(leg2Date.getDate() + validated.round_interval_days);
            insertMatch.run(competitionId, null, 'knockout', 2, teamIds[i + 1], teamIds[i], leg2Date.toISOString().split('T')[0]);
            generatedCount++;
          }
        }
      } else if (competition.format_type === 'friendly') {
        // Friendly: just pair teams sequentially, single matches
        const teamIds = registrations.map(r => r.team_id);
        const date = new Date(validated.start_date);

        for (let i = 0; i < teamIds.length; i += 2) {
          if (i + 1 < teamIds.length) {
            insertMatch.run(competitionId, null, 'friendly', 1, teamIds[i], teamIds[i + 1], date.toISOString().split('T')[0]);
            generatedCount++;
          }
        }
      }
    });

    generateAndInsert();

    logAudit(user.id, 'GENERATE_FIXTURES', 'competition', competitionId, `Generated ${generatedCount} matches for format ${competition.format_type}`, request.headers.get('x-forwarded-for'));

    return NextResponse.json({
      generated: generatedCount,
      format: competition.format_type,
      message: `${generatedCount} partidas geradas com sucesso`
    }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    if (error instanceof Error && error.message.includes('Crie os grupos')) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error generating fixtures:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const competitionId = parseInt(params.id);
  if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

  const db = getDb();
  const competition = db.prepare('SELECT * FROM competitions WHERE id = ?').get(competitionId) as Competition | undefined;
  if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

  if (user.role === 'admin_liga' && !userHasLeagueAccess(user.id, competition.league_id)) {
    return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
  }

  // Only allow deletion if no matches have been played
  const finishedMatches = (db.prepare("SELECT COUNT(*) as c FROM matches WHERE competition_id = ? AND status = 'finished'").get(competitionId) as { c: number }).c;
  if (finishedMatches > 0) {
    return NextResponse.json({ error: 'Não é possível remover confrontos após partidas finalizadas' }, { status: 400 });
  }

  const result = db.prepare('DELETE FROM matches WHERE competition_id = ?').run(competitionId);

  logAudit(user.id, 'DELETE_FIXTURES', 'competition', competitionId, `Deleted ${result.changes} matches`, request.headers.get('x-forwarded-for'));

  return NextResponse.json({ deleted: result.changes });
}