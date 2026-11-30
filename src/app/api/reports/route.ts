import { NextRequest, NextResponse } from 'next/server';
import { getUserFromToken } from '@/lib/auth';
import { getDb, userHasLeagueAccess } from '@/lib/db';

function toCSV(rows: Record<string, unknown>[]): string {
 if (rows.length === 0) return '';
 const headers = Object.keys(rows[0]);
 const lines = [headers.join(';')];
 for (const row of rows) {
 lines.push(headers.map(h => {
 const val = row[h];
 if (val === null || val === undefined) return '';
 const str = String(val);
 return str.includes(';') || str.includes('"') || str.includes('\n') ? `"${str.replace(/"/g, '""')}"` : str;
 }).join(';'));
 }
 return '﻿' + lines.join('\n'); // BOM for Excel UTF-8
}

export async function GET(request: NextRequest) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const url = request.nextUrl;
 const reportType = url.searchParams.get('type');
 const format = url.searchParams.get('format') || 'json';
 const leagueId = parseInt(url.searchParams.get('league_id') || '0');
 const competitionId = parseInt(url.searchParams.get('competition_id') || '0');
 const dateFrom = url.searchParams.get('date_from') || '';
 const dateTo = url.searchParams.get('date_to') || '';

 const db = getDb();

 if (user.role === 'admin_liga' && leagueId && !(await userHasLeagueAccess(user.id, leagueId))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 let data: Record<string, unknown>[] = [];
 let filename = 'relatorio.csv';

 switch (reportType) {
 case 'teams': {
 let query = `SELECT t.*, l.name as league_name FROM teams t JOIN leagues l ON l.id = t.league_id`;
 const params: unknown[] = [];
 const where: string[] = [];
 if (user.role === 'admin_liga') {
 if (leagueId) { where.push('t.league_id = ?'); params.push(leagueId); }
 else { where.push(`t.league_id IN (SELECT league_id FROM league_users WHERE user_id = ?)`); params.push(user.id); }
 } else if (leagueId) { where.push('t.league_id = ?'); params.push(leagueId); }
 if (where.length) query += ' WHERE ' + where.join(' AND ');
 query += ' ORDER BY l.name, t.name';
 const result = await db.execute({ sql: query, args: params as any[] });
 data = result.rows as unknown as Record<string, unknown>[];
 filename = 'equipes.csv';
 break;
 }
 case 'athletes': {
 let query = `SELECT a.*, t.name as team_name, l.name as league_name FROM athletes a LEFT JOIN teams t ON t.id = a.team_id JOIN leagues l ON l.id = a.league_id`;
 const params: unknown[] = [];
 const where: string[] = [];
 if (user.role === 'admin_liga') {
 if (leagueId) { where.push('a.league_id = ?'); params.push(leagueId); }
 else { where.push(`a.league_id IN (SELECT league_id FROM league_users WHERE user_id = ?)`); params.push(user.id); }
 } else if (leagueId) { where.push('a.league_id = ?'); params.push(leagueId); }
 if (where.length) query += ' WHERE ' + where.join(' AND ');
 query += ' ORDER BY l.name, t.name, a.name';
 const result = await db.execute({ sql: query, args: params as any[] });
 data = result.rows as unknown as Record<string, unknown>[];
 filename = 'atletas.csv';
 break;
 }
 case 'standings': {
 if (!competitionId) return NextResponse.json({ error: 'competition_id é obrigatório para relatório de classificação' }, { status: 400 });
 const compResult = await db.execute({ sql: 'SELECT * FROM competitions WHERE id = ?', args: [competitionId] });
 const comp = compResult.rows[0] as unknown as Record<string, unknown> | undefined;
 if (!comp) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });
 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, comp.league_id as number))) {
 return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
 }
 const teamsResult = await db.execute({
 sql: `SELECT tr.team_id, t.name as team_name FROM team_registrations tr JOIN teams t ON t.id = tr.team_id WHERE tr.competition_id = ? AND tr.status = 'approved'`,
 args: [competitionId],
 });
 const teams = teamsResult.rows as unknown as Array<{ team_id: number; team_name: string }>;
 const matchesResult = await db.execute({
 sql: `SELECT home_team_id, away_team_id, home_score, away_score FROM matches WHERE competition_id = ? AND status = 'finished' AND confirmed_at IS NOT NULL`,
 args: [competitionId],
 });
 const matches = matchesResult.rows as unknown as Array<{ home_team_id: number; away_team_id: number; home_score: number | null; away_score: number | null }>;
 const pw = (comp.points_win as number) || 3;
 const pd = (comp.points_draw as number) || 1;
 const pl = (comp.points_loss as number) || 0;
 const map = new Map<number, { team_name: string; J: number; V: number; E: number; D: number; GP: number; GC: number; SG: number; Pts: number }>();
 for (const t of teams) map.set(t.team_id, { team_name: t.team_name, J: 0, V: 0, E: 0, D: 0, GP: 0, GC: 0, SG: 0, Pts: 0 });
 for (const m of matches) {
 const hs = m.home_score ?? 0; const as_ = m.away_score ?? 0;
 const h = map.get(m.home_team_id); const a = map.get(m.away_team_id);
 if (h) { h.J++; h.GP += hs; h.GC += as_; if (hs > as_) { h.V++; h.Pts += pw; } else if (hs === as_) { h.E++; h.Pts += pd; } else { h.D++; h.Pts += pl; } }
 if (a) { a.J++; a.GP += as_; a.GC += hs; if (as_ > hs) { a.V++; a.Pts += pw; } else if (as_ === hs) { a.E++; a.Pts += pd; } else { a.D++; a.Pts += pl; } }
 }
 data = Array.from(map.values()).map(r => ({ ...r, SG: r.GP - r.GC })).sort((a, b) => b.Pts - a.Pts || b.V - a.V || b.SG - a.SG);
 filename = `classificacao_${competitionId}.csv`;
 break;
 }
 case 'matches': {
 if (!competitionId) return NextResponse.json({ error: 'competition_id é obrigatório' }, { status: 400 });
 const compResult = await db.execute({ sql: 'SELECT league_id FROM competitions WHERE id = ?', args: [competitionId] });
 const comp = compResult.rows[0] as unknown as { league_id: number } | undefined;
 if (!comp) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });
 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, comp.league_id))) {
 return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
 }
 const result = await db.execute({
 sql: `SELECT m.round, ht.name as mandante, at.name as visitante, m.home_score, m.away_score, m.match_date, m.status, m.venue
 FROM matches m
 JOIN teams ht ON ht.id = m.home_team_id
 JOIN teams at ON at.id = m.away_team_id
 WHERE m.competition_id = ?
 ORDER BY m.match_date, m.round`,
 args: [competitionId],
 });
 data = result.rows as unknown as Record<string, unknown>[];
 filename = `partidas_${competitionId}.csv`;
 break;
 }
 case 'disciplinary': {
 if (!competitionId) return NextResponse.json({ error: 'competition_id é obrigatório' }, { status: 400 });
 const compResult = await db.execute({ sql: 'SELECT league_id FROM competitions WHERE id = ?', args: [competitionId] });
 const comp = compResult.rows[0] as unknown as { league_id: number } | undefined;
 if (!comp) return NextResponse.json({ error: 'Competição não encontrada' }, { status: 404 });
 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, comp.league_id))) {
 return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
 }
 const result = await db.execute({
 sql: `SELECT a.name as atleta, t.name as equipe, dr.record_type as tipo, dr.description as descricao, dr.suspension_matches as jogos_suspensao, dr.issued_at as data
 FROM disciplinary_records dr
 JOIN athletes a ON a.id = dr.athlete_id
 LEFT JOIN teams t ON t.id = a.team_id
 WHERE dr.competition_id = ?
 ORDER BY dr.issued_at DESC`,
 args: [competitionId],
 });
 data = result.rows as unknown as Record<string, unknown>[];
 filename = `disciplina_${competitionId}.csv`;
 break;
 }
 case 'audit': {
 if (user.role !== 'superadmin') return NextResponse.json({ error: 'Apenas superadministradores' }, { status: 403 });
 let query = `SELECT al.*, u.name as usuario FROM audit_logs al LEFT JOIN users u ON u.id = al.user_id`;
 const params: unknown[] = [];
 const where: string[] = [];
 if (dateFrom) { where.push('al.created_at >= ?'); params.push(dateFrom); }
 if (dateTo) { where.push('al.created_at <= ?'); params.push(dateTo + 'T23:59:59'); }
 if (where.length) query += ' WHERE ' + where.join(' AND ');
 query += ' ORDER BY al.created_at DESC LIMIT 5000';
 const result = await db.execute({ sql: query, args: params as any[] });
 data = result.rows as unknown as Record<string, unknown>[];
 filename = 'auditoria.csv';
 break;
 }
 default:
 return NextResponse.json({ error: 'Tipo de relatório inválido. Opções: teams, athletes, standings, matches, disciplinary, audit' }, { status: 400 });
 }

 if (format === 'csv') {
 const csv = toCSV(data);
 return new NextResponse(csv, {
 headers: {
 'Content-Type': 'text/csv; charset=utf-8',
 'Content-Disposition': `attachment; filename="${filename}"`,
 },
 });
 }

 return NextResponse.json({ data, count: data.length, type: reportType });
}