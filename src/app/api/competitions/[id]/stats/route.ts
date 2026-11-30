import { NextRequest, NextResponse } from 'next/server';
import { getUserFromToken } from '@/lib/auth';
import { getDb, userHasLeagueAccess, type Competition } from '@/lib/db';

export async function GET(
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

 // Top scorers
 const topScorers = db.prepare(`
 SELECT me.athlete_id, a.name as athlete_name, a.photo_url, t.name as team_name, COUNT(*) as goals
 FROM match_events me
 JOIN athletes a ON a.id = me.athlete_id
 JOIN teams t ON t.id = me.team_id
 JOIN matches m ON m.id = me.match_id
 WHERE me.event_type IN ('goal', 'penalty_scored')
 AND m.competition_id = ? AND m.status = 'finished' AND m.confirmed_at IS NOT NULL
 GROUP BY me.athlete_id
 ORDER BY goals DESC, a.name ASC
 LIMIT 20
 `).all(competitionId) as Array<{ athlete_id: number; athlete_name: string; photo_url: string | null; team_name: string; goals: number }>;

 // Top assists
 const topAssists = db.prepare(`
 SELECT me.athlete_id, a.name as athlete_name, a.photo_url, t.name as team_name, COUNT(*) as assists
 FROM match_events me
 JOIN athletes a ON a.id = me.athlete_id
 JOIN teams t ON t.id = me.team_id
 JOIN matches m ON m.id = me.match_id
 WHERE me.event_type = 'assist'
 AND m.competition_id = ? AND m.status = 'finished' AND m.confirmed_at IS NOT NULL
 GROUP BY me.athlete_id
 ORDER BY assists DESC, a.name ASC
 LIMIT 20
 `).all(competitionId) as Array<{ athlete_id: number; athlete_name: string; photo_url: string | null; team_name: string; assists: number }>;

 // Most cards (yellow + red)
 const mostCards = db.prepare(`
 SELECT me.athlete_id, a.name as athlete_name, t.name as team_name,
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
 LIMIT 20
 `).all(competitionId) as Array<{ athlete_id: number; athlete_name: string; team_name: string; yellow_cards: number; red_cards: number; total_cards: number }>;

 // Team stats: goals scored/conceded per team
 const teamStats = db.prepare(`
 SELECT t.id as team_id, t.name as team_name,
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
 ORDER BY goals_for DESC
 `).all(competitionId, competitionId) as Array<{ team_id: number; team_name: string; goals_for: number; goals_against: number; matches_played: number }>;

 // Best attack (most goals scored)
 const bestAttack = [...teamStats].sort((a, b) => b.goals_for - a.goals_for).slice(0, 5);

 // Best defense (fewest goals conceded)
 const bestDefense = [...teamStats].filter(t => t.matches_played > 0).sort((a, b) => a.goals_against - b.goals_against).slice(0, 5);

 // Overall competition stats
 const totalMatches = (db.prepare("SELECT COUNT(*) as c FROM matches WHERE competition_id = ? AND status = 'finished' AND confirmed_at IS NOT NULL").get(competitionId) as { c: number }).c;
 const totalGoals = (db.prepare(`
 SELECT COALESCE(SUM(home_score), 0) + COALESCE(SUM(away_score), 0) as total
 FROM matches WHERE competition_id = ? AND status = 'finished' AND confirmed_at IS NOT NULL
 `).get(competitionId) as { total: number }).total;
 const avgGoalsPerMatch = totalMatches > 0 ? Math.round((totalGoals / totalMatches) * 100) / 100 : 0;

 const totalEvents = (db.prepare(`
 SELECT COUNT(*) as c FROM match_events me
 JOIN matches m ON m.id = me.match_id
 WHERE m.competition_id = ? AND m.status = 'finished' AND m.confirmed_at IS NOT NULL
 `).get(competitionId) as { c: number }).c;

 return NextResponse.json({
 topScorers,
 topAssists,
 mostCards,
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