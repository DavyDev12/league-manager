export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';
import Link from 'next/link';

export default async function CompetitionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin_liga') {
    redirect('/dashboard');
  }

  await initDatabase();
  const { id } = await params;
  const compId = Number(id);

  const compResult = await dbExec('SELECT * FROM competitions WHERE id = ?', [compId]);
  const competition = compResult.rows[0] as Record<string, unknown> | undefined;

  if (!competition) {
    return (
      <div className="card text-center py-12">
        <p className="text-gray-400">Competição não encontrada.</p>
        <Link href="/dashboard/liga/competitions" className="text-gold-400 hover:text-gold-300 mt-4 inline-block">
          ← Voltar
        </Link>
      </div>
    );
  }

  // Fetch related data for tabs
  const [teamsResult, standingsResult, matchesResult, statsResult, awardsResult] = await Promise.all([
    dbExec(
      `SELECT ct.*, t.name as team_name, t.logo_url
       FROM competition_teams ct
       JOIN teams t ON ct.team_id = t.id
       WHERE ct.competition_id = ?
       ORDER BY t.name`,
      [compId]
    ),
    dbExec(
      `SELECT t.name as team_name, t.id as team_id,
              COUNT(m.id) as played,
              SUM(CASE WHEN m.home_team_id = t.id AND m.home_score > m.away_score THEN 1
                       WHEN m.away_team_id = t.id AND m.away_score > m.home_score THEN 1
                       ELSE 0 END) as wins,
              SUM(CASE WHEN m.home_score = m.away_score THEN 1 ELSE 0 END) as draws,
              SUM(CASE WHEN m.home_team_id = t.id AND m.home_score < m.away_score THEN 1
                       WHEN m.away_team_id = t.id AND m.away_score < m.home_score THEN 1
                       ELSE 0 END) as losses
       FROM competition_teams ct
       JOIN teams t ON ct.team_id = t.id
       LEFT JOIN matches m ON (m.home_team_id = t.id OR m.away_team_id = t.id) AND m.competition_id = ? AND m.status = 'finished'
       WHERE ct.competition_id = ? AND ct.status = 'aprovada'
       GROUP BY t.id, t.name
       ORDER BY wins DESC, draws DESC`,
      [compId, compId]
    ),
    dbExec(
      `SELECT m.*, ht.name as home_team_name, at.name as away_team_name
       FROM matches m
       JOIN teams ht ON m.home_team_id = ht.id
       JOIN teams at ON m.away_team_id = at.id
       WHERE m.competition_id = ?
       ORDER BY m.match_date ASC, m.round ASC`,
      [compId]
    ),
    dbExec(
      `SELECT a.full_name, t.name as team_name, COUNT(me.id) as goals
       FROM match_events me
       JOIN athletes a ON me.athlete_id = a.id
       JOIN teams t ON me.team_id = t.id
       JOIN matches m ON me.match_id = m.id
       WHERE m.competition_id = ? AND me.event_type IN ('goal', 'penalty_goal')
       GROUP BY a.id, a.full_name, t.name
       ORDER BY goals DESC
       LIMIT 10`,
      [compId]
    ),
    dbExec(
      `SELECT aw.*, t.name as team_name, a.full_name as athlete_name
       FROM awards aw
       LEFT JOIN teams t ON aw.recipient_team_id = t.id
       LEFT JOIN athletes a ON aw.recipient_athlete_id = a.id
       WHERE aw.competition_id = ?
       ORDER BY aw.awarded_at DESC`,
      [compId]
    ),
  ]);

  const statusLabels: Record<string, string> = {
    planejamento: 'Planejamento',
    inscricoes_abertas: 'Inscrições Abertas',
    em_andamento: 'Em Andamento',
    pausada: 'Pausada',
    finalizada: 'Finalizada',
    cancelada: 'Cancelada',
  };

  const formatLabels: Record<string, string> = {
    pontos_corridos: 'Pontos Corridos',
    mata_mata: 'Mata-Mata',
    hibrido: 'Híbrido',
  };

  const awardLabels: Record<string, string> = {
    campeao: '🏆 Campeão',
    vice_campeao: '🥈 Vice-Campeão',
    terceiro_lugar: '🥉 Terceiro Lugar',
    artilheiro: '⚽ Artilheiro',
    melhor_goleiro: '🧤 Melhor Goleiro',
    melhor_defensor: '🛡️ Melhor Defensor',
    fair_play: '🤝 Fair Play',
    revelacao: '⭐ Revelação',
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/dashboard/liga/competitions" className="text-gray-400 hover:text-white text-sm mb-2 inline-block">
            ← Voltar
          </Link>
          <h1 className="text-2xl font-bold text-white">{competition.name as string}</h1>
          <p className="text-gray-400">
            {competition.season as string} • {formatLabels[competition.format as string] || String(competition.format)} •{' '}
            <span className="text-gold-400">{statusLabels[competition.status as string] || String(competition.status)}</span>
          </p>
        </div>
        <button className="btn-secondary text-sm">Editar</button>
      </div>

      {/* Tabs */}
      <div className="border-b border-navy-700">
        <nav className="flex gap-6 overflow-x-auto">
          {['Visão Geral', 'Equipes', 'Classificação', 'Jogos', 'Estatísticas', 'Premiações'].map((tab, i) => (
            <button
              key={tab}
              className={`pb-3 px-1 text-sm font-medium whitespace-nowrap transition-colors ${
                i === 0 ? 'text-gold-400 border-b-2 border-gold-400' : 'text-gray-400 hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content - Visão Geral (default) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card lg:col-span-2">
          <h2 className="text-lg font-semibold text-white mb-4">Regulamento</h2>
          {(competition.regulations as string) ? (
            <div className="prose prose-invert max-w-none text-gray-300 text-sm whitespace-pre-wrap">
              {competition.regulations as string}
            </div>
          ) : (
            <p className="text-gray-500">Nenhum regulamento definido.</p>
          )}
        </div>

        <div className="space-y-4">
          <div className="card">
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Configuração</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Vitória</span>
                <span className="text-white font-mono">{competition.points_win as number} pts</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Empate</span>
                <span className="text-white font-mono">{competition.points_draw as number} pts</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Derrota</span>
                <span className="text-white font-mono">{competition.points_loss as number} pts</span>
              </div>
            </div>
          </div>

          <div className="card">
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Período</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Início</span>
                <span className="text-white">
                  {competition.start_date ? new Date(competition.start_date as string).toLocaleDateString('pt-BR') : '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Fim</span>
                <span className="text-white">
                  {competition.end_date ? new Date(competition.end_date as string).toLocaleDateString('pt-BR') : '-'}
                </span>
              </div>
            </div>
          </div>

          <div className="card">
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Resumo</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Equipes inscritas</span>
                <span className="text-white">{teamsResult.rows.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Jogos realizados</span>
                <span className="text-white">
                  {(matchesResult.rows as Array<{ status: string }>).filter((m) => m.status === 'finished').length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Prêmios</span>
                <span className="text-white">{awardsResult.rows.length}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Equipes Section */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Equipes Inscritas</h2>
          <button className="btn-secondary text-xs">Gerenciar Inscrições</button>
        </div>
        {teamsResult.rows.length === 0 ? (
          <p className="text-gray-500 text-center py-6">Nenhuma equipe inscrita.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Equipe</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Grupo</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Inscrito em</th>
                </tr>
              </thead>
              <tbody>
                {(teamsResult.rows as Array<{ team_name: string; group_name: string | null; status: string; registered_at: string }>).map((team, i) => (
                  <tr key={i} className="border-b border-navy-800 last:border-0">
                    <td className="py-3 px-4 text-white font-medium">{team.team_name}</td>
                    <td className="py-3 px-4 text-gray-300">{team.group_name || '-'}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${
                        team.status === 'aprovada' ? 'bg-green-900/50 text-green-400 border-green-700' :
                        team.status === 'rejeitada' ? 'bg-red-900/50 text-red-400 border-red-700' :
                        'bg-yellow-900/50 text-yellow-400 border-yellow-700'
                      }`}>
                        {team.status === 'aprovada' ? 'Aprovada' : team.status === 'rejeitada' ? 'Rejeitada' : 'Pendente'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-500">
                      {new Date(team.registered_at).toLocaleDateString('pt-BR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Classificação Section */}
      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Classificação</h2>
        {standingsResult.rows.length === 0 ? (
          <p className="text-gray-500 text-center py-6">Sem dados de classificação.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium w-12">#</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Equipe</th>
                  <th className="text-center py-3 px-4 text-gray-400 font-medium">J</th>
                  <th className="text-center py-3 px-4 text-gray-400 font-medium">V</th>
                  <th className="text-center py-3 px-4 text-gray-400 font-medium">E</th>
                  <th className="text-center py-3 px-4 text-gray-400 font-medium">D</th>
                  <th className="text-center py-3 px-4 text-gray-400 font-medium">Pts</th>
                </tr>
              </thead>
              <tbody>
                {(standingsResult.rows as Array<{ team_name: string; played: number; wins: number; draws: number; losses: number }>).map((row, i) => {
                  const points = row.wins * (competition.points_win as number) + row.draws * (competition.points_draw as number);
                  return (
                    <tr key={i} className="border-b border-navy-800 last:border-0">
                      <td className="py-3 px-4 text-gray-400 font-mono">{i + 1}</td>
                      <td className="py-3 px-4 text-white font-medium">{row.team_name}</td>
                      <td className="py-3 px-4 text-center text-gray-300">{row.played ?? 0}</td>
                      <td className="py-3 px-4 text-center text-green-400">{row.wins ?? 0}</td>
                      <td className="py-3 px-4 text-center text-gray-300">{row.draws ?? 0}</td>
                      <td className="py-3 px-4 text-center text-red-400">{row.losses ?? 0}</td>
                      <td className="py-3 px-4 text-center text-gold-400 font-bold">{points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Jogos Section */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Jogos</h2>
          <button className="btn-secondary text-xs">Gerar Tabela</button>
        </div>
        {matchesResult.rows.length === 0 ? (
          <p className="text-gray-500 text-center py-6">Nenhum jogo agendado.</p>
        ) : (
          <div className="space-y-3">
            {(matchesResult.rows as Array<{
              id: number; round: number | null; match_date: string | null;
              home_team_name: string; away_team_name: string;
              home_score: number | null; away_score: number | null; status: string;
            }>).map((match) => (
              <div key={match.id} className="bg-navy-800/50 rounded-lg p-4 flex items-center justify-between">
                <div className="text-xs text-gray-500 w-20">
                  {match.round ? `R${match.round}` : '-'}
                  {match.match_date && (
                    <div>{new Date(match.match_date).toLocaleDateString('pt-BR')}</div>
                  )}
                </div>
                <div className="flex-1 text-center">
                  <div className="flex items-center justify-center gap-4">
                    <span className="text-white font-medium w-32 text-right">{match.home_team_name}</span>
                    <span className="text-gold-400 font-bold text-lg min-w-[60px]">
                      {match.status === 'finished' ? `${match.home_score ?? 0} x ${match.away_score ?? 0}` : 'vs'}
                    </span>
                    <span className="text-white font-medium w-32 text-left">{match.away_team_name}</span>
                  </div>
                </div>
                <div className="w-20 text-right">
                  <span className={`px-2 py-1 rounded text-xs font-medium ${
                    match.status === 'finished' ? 'bg-green-900/50 text-green-400' :
                    match.status === 'scheduled' ? 'bg-blue-900/50 text-blue-400' :
                    'bg-gray-900/50 text-gray-400'
                  }`}>
                    {match.status === 'finished' ? 'Encerrado' : match.status === 'scheduled' ? 'Agendado' : match.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Estatísticas Section */}
      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Artilheiros</h2>
        {statsResult.rows.length === 0 ? (
          <p className="text-gray-500 text-center py-6">Sem estatísticas disponíveis.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium w-12">#</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Atleta</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Equipe</th>
                  <th className="text-center py-3 px-4 text-gray-400 font-medium">Gols</th>
                </tr>
              </thead>
              <tbody>
                {(statsResult.rows as Array<{ full_name: string; team_name: string; goals: number }>).map((row, i) => (
                  <tr key={i} className="border-b border-navy-800 last:border-0">
                    <td className="py-3 px-4 text-gray-400 font-mono">{i + 1}</td>
                    <td className="py-3 px-4 text-white font-medium">{row.full_name}</td>
                    <td className="py-3 px-4 text-gray-300">{row.team_name}</td>
                    <td className="py-3 px-4 text-center text-gold-400 font-bold">{row.goals}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Premiações Section */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Premiações</h2>
          <button className="btn-secondary text-xs">Adicionar Prêmio</button>
        </div>
        {awardsResult.rows.length === 0 ? (
          <p className="text-gray-500 text-center py-6">Nenhuma premiação registrada.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {(awardsResult.rows as Array<{ award_type: string; team_name: string | null; athlete_name: string | null; description: string | null }>).map((award, i) => (
              <div key={i} className="bg-navy-800/50 rounded-lg p-4 text-center">
                <div className="text-2xl mb-2">{awardLabels[award.award_type]?.split(' ')[0] || '🏅'}</div>
                <p className="text-gold-400 font-medium text-sm">{awardLabels[award.award_type]?.split(' ').slice(1).join(' ') || award.award_type}</p>
                <p className="text-white font-bold mt-1">{award.team_name || award.athlete_name || '-'}</p>
                {award.description && <p className="text-gray-500 text-xs mt-1">{award.description}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}