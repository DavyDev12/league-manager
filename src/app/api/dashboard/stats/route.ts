import { NextRequest, NextResponse } from 'next/server';
import { getUserFromToken } from '@/lib/auth';
import { getDb, getUserLeagues } from '@/lib/db';

export async function GET(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const db = getDb();

 if (user.role === 'superadmin') {
 const leaguesTotal = Number((await db.execute({ sql: "SELECT COUNT(*) as c FROM leagues", args: [] })).rows[0]?.c ?? 0);
 const leaguesActive = Number((await db.execute({ sql: "SELECT COUNT(*) as c FROM leagues WHERE status = 'active'", args: [] })).rows[0]?.c ?? 0);
 const leaguesSuspended = Number((await db.execute({ sql: "SELECT COUNT(*) as c FROM leagues WHERE status = 'suspended'", args: [] })).rows[0]?.c ?? 0);
 const usersTotal = Number((await db.execute({ sql: "SELECT COUNT(*) as c FROM users WHERE status = 'active'", args: [] })).rows[0]?.c ?? 0);
 const sportsTotal = Number((await db.execute({ sql: "SELECT COUNT(*) as c FROM sports", args: [] })).rows[0]?.c ?? 0);
 const teamsTotal = Number((await db.execute({ sql: "SELECT COUNT(*) as c FROM teams", args: [] })).rows[0]?.c ?? 0);
 const athletesTotal = Number((await db.execute({ sql: "SELECT COUNT(*) as c FROM athletes", args: [] })).rows[0]?.c ?? 0);
 const competitionsOngoing = Number((await db.execute({ sql: "SELECT COUNT(*) as c FROM competitions WHERE status = 'ongoing'", args: [] })).rows[0]?.c ?? 0);

 const recentActivityResult = await db.execute({
 sql: `SELECT al.*, u.name as user_name FROM audit_logs al LEFT JOIN users u ON u.id = al.user_id ORDER BY al.created_at DESC LIMIT 10`,
 args: [],
 });

 return NextResponse.json({
 stats: { leaguesTotal, leaguesActive, leaguesSuspended, usersTotal, sportsTotal, teamsTotal, athletesTotal, competitionsOngoing },
 recentActivity: recentActivityResult.rows,
 });
 }

 // admin_liga: stats scoped to their leagues
 const userLeagues = await getUserLeagues(user.id);
 const leagueIds = userLeagues.map(l => l.id);

 if (leagueIds.length === 0) {
 return NextResponse.json({
 stats: { leaguesCount: 0, teamsTotal: 0, athletesTotal: 0, competitionsOngoing: 0, upcomingMatches: 0 },
 leagues: [],
 recentActivity: [],
 });
 }

 const placeholders = leagueIds.map(() => '?').join(',');
 const idsArgs = [...leagueIds] as any[];

 const teamsTotal = Number((await db.execute({ sql: `SELECT COUNT(*) as c FROM teams WHERE league_id IN (${placeholders})`, args: idsArgs })).rows[0]?.c ?? 0);
 const athletesTotal = Number((await db.execute({ sql: `SELECT COUNT(*) as c FROM athletes WHERE league_id IN (${placeholders})`, args: idsArgs })).rows[0]?.c ?? 0);
 const competitionsOngoing = Number((await db.execute({ sql: `SELECT COUNT(*) as c FROM competitions WHERE league_id IN (${placeholders}) AND status = 'ongoing'`, args: idsArgs })).rows[0]?.c ?? 0);
 const upcomingMatches = Number((await db.execute({ sql: `SELECT COUNT(*) as c FROM matches m JOIN competitions c ON c.id = m.competition_id WHERE c.league_id IN (${placeholders}) AND m.status = 'scheduled'`, args: idsArgs })).rows[0]?.c ?? 0);

 const recentActivityResult = await db.execute({
 sql: `SELECT al.*, u.name as user_name FROM audit_logs al LEFT JOIN users u ON u.id = al.user_id WHERE al.entity_type IN ('team', 'athlete', 'competition', 'match', 'transfer', 'league_user') ORDER BY al.created_at DESC LIMIT 10`,
 args: [],
 });

 return NextResponse.json({
 stats: { leaguesCount: leagueIds.length, teamsTotal, athletesTotal, competitionsOngoing, upcomingMatches },
 leagues: userLeagues.map(l => ({ id: l.id, name: l.name, role: l.league_role })),
 recentActivity: recentActivityResult.rows,
 });
}