import { NextRequest, NextResponse } from 'next/server';
import { getUserFromToken } from '@/lib/auth';
import { getDb, userHasLeagueAccess, type Competition } from '@/lib/db';

export async function GET(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const competitionId = parseInt(params.id);
 if (isNaN(competitionId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 const db = getDb();
 const compResult = await db.execute({ sql: 'SELECT * FROM competitions WHERE id = ?', args: [competitionId] });
 const competition = compResult.rows[0] as unknown as Competition | undefined;
 if (!competition) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, competition.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 const topScorersResult = await db.execute({
 sql: `SELECT me.athlete_id, a.name as athlete_name, a.photo_url, t.name as team_name, COUNT(*) as goals
 FROM match_events me
 JOIN athletes a ON a.id = me.athlete_id
 JOIN teams t ON t.id = me.team_id
 JOIN matches m ON m.id = me.match_id
 WHERE me.event_type IN ('goal', 'penalty_scored')
 AND m.competition_id = ? AND m.status = 'finished' AND m.confirmed_at IS NOT NULL
 GROUP BY me.athlete_id
 ORDER BY goals DESC, a.name ASC
 LIMIT 20`,
 args: [competitionId],
 });

 const topAssistsResult = await db.execute({
 sql: `SELECT me.athlete_id, a.name as athlete_name, a.photo_url, t.name as team_name, COUNT(*) as assists
 FROM match_events me
 JOIN athletes a ON a.id = me.athlete_id
 JOIN teams t ON t.id = me.team_id
 JOIN matches m ON m.id = me.match_id
 WHERE me.event_type = 'assist'
 AND m.competition_id = ? AND m.status = 'finished' AND m.confirmed_at IS NOT NULL
 GROUP BY me.athlete_id
 ORDER BY assists DESC, a.name ASC
 LIMIT 20`,
 args: [competitionId],
 });

 const mostCardsResult = await db.execute({
 sql: `SELECT me.athlete_id, a.name as athlete_name, t.name as team_name,
 SUM(CASE WHEN me.event_type = 'yellow_card' THEN 1 ELSE 0 END) as yellow_cards,
 SUM(CASE WHEN me.event_type IN ('red_card', 'second_yellow') THEN 1 ELSE 0 END) as red_cards,
 COUNT(*) as total_cards
 FROM match_events me
 JOIN athletes a ON a.id = me.athlete_id
 JOIN teams t ON t.id = me.team_id
 JOIN matches m ON m.id = me.match_id
 WHERE me.event_type IN ('yellow_card', 'red_card', 'second_yellow')
 AND m.competition_id = ? AND m.status = 'finished' AND m.confirmed_at IS NOT NULL
 GROUP BY me.athlete_id
 ORDER BY red_cards DESC, yellow_cards DESC, a.name ASC
 LIMIT 20`,
 args: [competitionId],
 });

 const teamStatsResult = await db.execute({
 sql: `SELECT t.id as team_id, t.name as team_name,
 COALESCE(SUM(CASE WHEN m.home_team_id = t.id THEN m.home_score ELSE 0 END), 0) +
 COALESCE(SUM(CASE WHEN m.away_team_id = t.id THEN m.away_score ELSE 0 END), 0) as goals_for,
 COALESCE(SUM(CASE WHEN m.home_team_id = t.id THEN m.away_score ELSE 0 END), 0) +
 COALESCE(SUM(CASE WHEN m.away_team_id = t.id THEN m.home_score ELSE 0 END), 0) as goals_against,
 COUNT(DISTINCT m.id) as matches_played
 FROM teams t
 JOIN team_registrations tr ON tr.team_id = t.id AND tr.competition_id = ? AND tr.status = 'approved'
 LEFT JOIN matches m ON m.competition_id = ? AND m.status = 'finished' AND m.confirmed_at IS NOT NULL
 AND (m.home_team_id = t.id OR m.away_team_id = t.id)
 GROUP BY t.id
 ORDER BY goals_for DESC`,
 args: [competitionId, competitionId],
 });
 const teamStats = teamStatsResult.rows as unknown as Array<{ team_id: number; team_name: string; goals_for: number; goals_against: number; matches_played: number }>;

 const bestAttack = [...teamStats].sort((a, b) => b.goals_for - a.goals_for).slice(0, 5);
 const bestDefense = [...teamStats].filter(t => t.matches_played > 0).sort((a, b) => a.goals_against - b.goals_against).slice(0, 5);

 const totalMatchesResult = await db.execute({
 sql: "SELECT COUNT(*) as c FROM matches WHERE competition_id = ? AND status = 'finished' AND confirmed_at IS NOT NULL",
 args: [competitionId],
 });
 const totalMatches = Number(totalMatchesResult.rows[0]?.c ?? 0);

 const totalGoalsResult = await db.execute({
 sql: `SELECT COALESCE(SUM(home_score), 0) + COALESCE(SUM(away_score), 0) as total
 FROM matches WHERE competition_id = ? AND status = 'finished' AND confirmed_at IS NOT NULL`,
 args: [competitionId],
 });
 const totalGoals = Number(totalGoalsResult.rows[0]?.total ?? 0);
 const avgGoalsPerMatch = totalMatches > 0 ? Math.round((totalGoals / totalMatches) * 100) / 100 : 0;

 const totalEventsResult = await db.execute({
 sql: `SELECT COUNT(*) as c FROM match_events me
 JOIN matches m ON m.id = me.match_id
 WHERE m.competition_id = ? AND m.status = 'finished' AND m.confirmed_at IS NOT NULL`,
 args: [competitionId],
 });
 const totalEvents = Number(totalEventsResult.rows[0]?.c ?? 0);

 return NextResponse.json({
 topScorers: topScorersResult.rows,
 topAssists: topAssistsResult.rows,
 mostCards: mostCardsResult.rows,
 teamStats,
 bestAttack,
 bestDefense,
 overview: {
 totalMatches,
 totalGoals,
 avgGoalsPerMatch,
 totalEvents,
 totalTeams: teamStats.length,
 },
 });
}