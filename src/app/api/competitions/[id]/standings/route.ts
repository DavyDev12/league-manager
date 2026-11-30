import { NextRequest, NextResponse } from 'next/server';
import { getUserFromToken } from '@/lib/auth';
import { getDb, userHasLeagueAccess, type Competition } from '@/lib/db';

type StandingRow = {
 team_id: number;
 team_name: string;
 shield_url: string | null;
 group_id: number | null;
 group_name: string | null;
 played: number;
 wins: number;
 draws: number;
 losses: number;
 goals_for: number;
 goals_against: number;
 goal_difference: number;
 points: number;
 win_percentage: number;
};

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

 // Get all approved teams in this competition
 const teams = db.prepare(`
 SELECT tr.team_id, tr.group_id, t.name as team_name, t.shield_url, cg.name as group_name
 FROM team_registrations tr
 JOIN teams t ON t.id = tr.team_id
 LEFT JOIN competition_groups cg ON cg.id = tr.group_id
 WHERE tr.competition_id = ? AND tr.status = 'approved'
 `).all(competitionId) as Array<{ team_id: number; group_id: number | null; team_name: string; shield_url: string | null; group_name: string | null }>;

 // Get all finished matches
 const matches = db.prepare(`
 SELECT home_team_id, away_team_id, home_score, away_score, group_id
 FROM matches
 WHERE competition_id = ? AND status = 'finished' AND confirmed_at IS NOT NULL
 `).all(competitionId) as Array<{ home_team_id: number; away_team_id: number; home_score: number | null; away_score: number | null; group_id: number | null }>;

 // Build standings
 const standingsMap = new Map<number, StandingRow>();

 for (const team of teams) {
 standingsMap.set(team.team_id, {
 team_id: team.team_id,
 team_name: team.team_name,
 shield_url: team.shield_url,
 group_id: team.group_id,
 group_name: team.group_name,
 played: 0,
 wins: 0,
 draws: 0,
 losses: 0,
 goals_for: 0,
 goals_against: 0,
 goal_difference: 0,
 points: 0,
 win_percentage: 0,
 });
 }

 for (const match of matches) {
 const hs = match.home_score ?? 0;
 const as_ = match.away_score ?? 0;

 const homeRow = standingsMap.get(match.home_team_id);
 const awayRow = standingsMap.get(match.away_team_id);

 if (homeRow) {
 homeRow.played++;
 homeRow.goals_for += hs;
 homeRow.goals_against += as_;
 if (hs > as_) {
 homeRow.wins++;
 homeRow.points += competition.points_win;
 } else if (hs === as_) {
 homeRow.draws++;
 homeRow.points += competition.points_draw;
 } else {
 homeRow.losses++;
 homeRow.points += competition.points_loss;
 }
 }

 if (awayRow) {
 awayRow.played++;
 awayRow.goals_for += as_;
 awayRow.goals_against += hs;
 if (as_ > hs) {
 awayRow.wins++;
 awayRow.points += competition.points_win;
 } else if (as_ === hs) {
 awayRow.draws++;
 awayRow.points += competition.points_draw;
 } else {
 awayRow.losses++;
 awayRow.points += competition.points_loss;
 }
 }
 }

 // Calculate derived fields
 for (const row of standingsMap.values()) {
 row.goal_difference = row.goals_for - row.goals_against;
 row.win_percentage = row.played > 0 ? Math.round((row.points / (row.played * Math.max(competition.points_win, 1))) * 100) : 0;
 }

 // Parse tiebreakers
 let tiebreakers: string[];
 try {
 tiebreakers = JSON.parse(competition.tiebreakers);
 } catch {
 tiebreakers = ['points', 'wins', 'goal_difference', 'goals_for'];
 }

 // Sort function based on tiebreakers
 const sortFn = (a: StandingRow, b: StandingRow): number => {
 for (const tb of tiebreakers) {
 let diff = 0;
 switch (tb) {
 case 'points': diff = b.points - a.points; break;
 case 'wins': diff = b.wins - a.wins; break;
 case 'goal_difference': diff = b.goal_difference - a.goal_difference; break;
 case 'goals_for': diff = b.goals_for - a.goals_for; break;
 case 'goals_against': diff = a.goals_against - b.goals_against; break; // fewer is better
 case 'played': diff = a.played - b.played; break; // fewer games = higher rank if same points
 default: diff = b.points - a.points;
 }
 if (diff !== 0) return diff;
 }
 return a.team_name.localeCompare(b.team_name);
 };

 // Group standings by group_id
 const groupedStandings = new Map<string, StandingRow[]>();
 const overallStandings: StandingRow[] = [];

 for (const row of standingsMap.values()) {
 overallStandings.push(row);
 const key = row.group_id ? String(row.group_id) : '__overall__';
 if (!groupedStandings.has(key)) {
 groupedStandings.set(key, []);
 }
 groupedStandings.get(key)!.push(row);
 }

 // Sort each group
 for (const [key, rows] of groupedStandings) {
 rows.sort(sortFn);
 // Add position
 rows.forEach((r, i) => { (r as StandingRow & { position: number }).position = i + 1; });
 }

 overallStandings.sort(sortFn);
 overallStandings.forEach((r, i) => { (r as StandingRow & { position: number }).position = i + 1; });

 return NextResponse.json({
 standings: overallStandings,
 groups: Object.fromEntries(groupedStandings),
 tiebreakers,
 pointsConfig: {
 win: competition.points_win,
 draw: competition.points_draw,
 loss: competition.points_loss,
 },
 totalMatchesFinished: matches.length,
 });
}