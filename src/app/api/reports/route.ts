import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin_liga') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
  }

  await initDatabase();

  const type = request.nextUrl.searchParams.get('type');
  const format = request.nextUrl.searchParams.get('format') || 'json';

  const leagueResult = await dbExec('SELECT id, name FROM leagues WHERE responsible_user_id = ? LIMIT 1', [user.id]);
  const league = leagueResult.rows[0] as Record<string, unknown> | undefined;

  if (!league) {
    return NextResponse.json({ error: 'Nenhuma liga vinculada' }, { status: 400 });
  }

  const leagueId = league.id as number;
  let data: Record<string, unknown>[] = [];
  let filename = 'report';

  switch (type) {
    case 'teams':
      data = (await dbExec('SELECT * FROM teams WHERE league_id = ? ORDER BY name', [leagueId])).rows as Record<string, unknown>[];
      filename = `equipes-${league.name}`;
      break;
    case 'athletes':
      data = (await dbExec(
        `SELECT a.*, t.name as team_name FROM athletes a JOIN teams t ON a.team_id = t.id WHERE t.league_id = ? ORDER BY a.full_name`,
        [leagueId]
      )).rows as Record<string, unknown>[];
      filename = `atletas-${league.name}`;
      break;
    case 'competitions':
      data = (await dbExec('SELECT * FROM competitions WHERE league_id = ? ORDER BY created_at DESC', [leagueId])).rows as Record<string, unknown>[];
      filename = `competicoes-${league.name}`;
      break;
    case 'transfers':
      data = (await dbExec(
        `SELECT tr.*, a.full_name as athlete_name, ft.name as from_team_name, tt.name as to_team_name
         FROM transfers tr
         JOIN athletes a ON tr.athlete_id = a.id
         JOIN teams ft ON tr.from_team_id = ft.id
         JOIN teams tt ON tr.to_team_id = tt.id
         WHERE ft.league_id = ? OR tt.league_id = ?
         ORDER BY tr.transfer_date DESC`,
        [leagueId, leagueId]
      )).rows as Record<string, unknown>[];
      filename = `transferencias-${league.name}`;
      break;
    case 'financial':
      data = (await dbExec(
        `SELECT tr.transfer_date, a.full_name as athlete_name, ft.name as from_team_name, tt.name as to_team_name, tr.type, tr.fee
         FROM transfers tr
         JOIN athletes a ON tr.athlete_id = a.id
         JOIN teams ft ON tr.from_team_id = ft.id
         JOIN teams tt ON tr.to_team_id = tt.id
         WHERE (ft.league_id = ? OR tt.league_id = ?) AND tr.status = 'aprovada' AND tr.fee IS NOT NULL
         ORDER BY tr.transfer_date DESC`,
        [leagueId, leagueId]
      )).rows as Record<string, unknown>[];
      filename = `financeiro-${league.name}`;
      break;
    default:
      return NextResponse.json({ error: 'Tipo de relatório inválido. Use: teams, athletes, competitions, transfers, financial' }, { status: 400 });
  }

  if (format === 'csv') {
    if (data.length === 0) {
      return new NextResponse('', {
        headers: { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${filename}.csv"` },
      });
    }

    const headers = Object.keys(data[0]!);
    const csvRows = [
      headers.join(','),
      ...data.map((row) =>
        headers.map((h) => {
          const val = row[h];
          if (val === null || val === undefined) return '';
          const str = String(val);
          return str.includes(',') || str.includes('"') || str.includes('\n')
            ? `"${str.replace(/"/g, '""')}"`
            : str;
        }).join(',')
      ),
    ];

    return new NextResponse(csvRows.join('\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}.csv"`,
      },
    });
  }

  return NextResponse.json({
    report_type: type,
    league: league.name,
    generated_at: new Date().toISOString(),
    count: data.length,
    data,
  });
}