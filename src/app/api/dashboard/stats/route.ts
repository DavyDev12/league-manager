import { NextRequest, NextResponse } from 'next/server';
import { getUserFromToken } from '@/lib/auth';
import { getDb, getUserLeagues } from '@/lib/db';

export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  const user = getUserFromToken(token);
  if (!user) {
    return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
  }

  const db = getDb();

  if (user.role === 'superadmin') {
    const leaguesTotal = (db.prepare("SELECT COUNT(*) as c FROM leagues").get() as { c: number }).c;
    const leaguesActive = (db.prepare("SELECT COUNT(*) as c FROM leagues WHERE status = 'active'").get() as { c: number }).c;
    const leaguesSuspended = (db.prepare("SELECT COUNT(*) as c FROM leagues WHERE status = 'suspended'").get() as { c: number }).c;
    const usersTotal = (db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'active'").get() as { c: number }).c;
    const sportsTotal = (db.prepare("SELECT COUNT(*) as c FROM sports").get() as { c: number }).c;
    const teamsTotal = (db.prepare("SELECT COUNT(*) as c FROM teams").get() as { c: number }).c;
    const athletesTotal = (db.prepare("SELECT COUNT(*) as c FROM athletes").get() as { c: number }).c;
    const competitionsOngoing = (db.prepare("SELECT COUNT(*) as c FROM competitions WHERE status = 'ongoing'").get() as { c: number }).c;

    const recentActivity = db.prepare(`
      SELECT al.*, u.name as user_name
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      ORDER BY al.created_at DESC
      LIMIT 10
    `).all() as Array<{ id: number; user_name: string | null; action: string; entity_type: string; created_at: string }>;

    return NextResponse.json({
      stats: {
        leaguesTotal,
        leaguesActive,
        leaguesSuspended,
        usersTotal,
        sportsTotal,
        teamsTotal,
        athletesTotal,
        competitionsOngoing,
      },
      recentActivity,
    });
  }

  // admin_liga: stats scoped to their leagues
  const userLeagues = getUserLeagues(user.id);
  const leagueIds = userLeagues.map(l => l.id);

  if (leagueIds.length === 0) {
    return NextResponse.json({
      stats: {
        leaguesCount: 0,
        teamsTotal: 0,
        athletesTotal: 0,
        competitionsOngoing: 0,
        upcomingMatches: 0,
      },
      leagues: [],
      recentActivity: [],
    });
  }

  const placeholders = leagueIds.map(() => '?').join(',');

  const teamsTotal = (db.prepare(`SELECT COUNT(*) as c FROM teams WHERE league_id IN (${placeholders})`).get(...leagueIds) as { c: number }).c;
  const athletesTotal = (db.prepare(`SELECT COUNT(*) as c FROM athletes WHERE league_id IN (${placeholders})`).get(...leagueIds) as { c: number }).c;
  const competitionsOngoing = (db.prepare(`SELECT COUNT(*) as c FROM competitions WHERE league_id IN (${placeholders}) AND status = 'ongoing'`).get(...leagueIds) as { c: number }).c;
  const upcomingMatches = (db.prepare(`SELECT COUNT(*) as c FROM matches m JOIN competitions c ON c.id = m.competition_id WHERE c.league_id IN (${placeholders}) AND m.status = 'scheduled'`).get(...leagueIds) as { c: number }).c;

  const recentActivity = db.prepare(`
    SELECT al.*, u.name as user_name
    FROM audit_logs al
    LEFT JOIN users u ON u.id = al.user_id
    WHERE al.entity_type IN ('team', 'athlete', 'competition', 'match', 'transfer', 'league_user')
    ORDER BY al.created_at DESC
    LIMIT 10
  `).all() as Array<{ id: number; user_name: string | null; action: string; entity_type: string; created_at: string }>;

  return NextResponse.json({
    stats: {
      leaguesCount: leagueIds.length,
      teamsTotal,
      athletesTotal,
      competitionsOngoing,
      upcomingMatches,
    },
    leagues: userLeagues.map(l => ({ id: l.id, name: l.name, role: l.league_role })),
    recentActivity,
  });
}