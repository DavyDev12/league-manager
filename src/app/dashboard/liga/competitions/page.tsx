export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';
import Link from 'next/link';

export default async function CompetitionsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin_liga') {
    redirect('/dashboard');
  }

  await initDatabase();

  const leagueResult = await dbExec(
    'SELECT id FROM leagues WHERE responsible_user_id = ? LIMIT 1',
    [user.id]
  );
  const league = leagueResult.rows[0] as Record<string, unknown> | undefined;

  if (!league) {
    return (
      <div className="card text-center py-12">
        <p className="text-gray-400">Nenhuma liga vinculada.</p>
      </div>
    );
  }

  const result = await dbExec(
    'SELECT * FROM competitions WHERE league_id = ? ORDER BY created_at DESC',
    [league.id as number]
  );

  const competitions = result.rows as Array<{
    id: number;
    name: string;
    season: string;
    format: string;
    status: string;
    start_date: string | null;
    end_date: string | null;
  }>;

  const statusLabels: Record<string, string> = {
    planejamento: 'Planejamento',
    inscricoes_abertas: 'Inscrições Abertas',
    em_andamento: 'Em Andamento',
    pausada: 'Pausada',
    finalizada: 'Finalizada',
    cancelada: 'Cancelada',
  };

  const statusColors: Record<string, string> = {
    planejamento: 'bg-gray-900/50 text-gray-400 border-gray-700',
    inscricoes_abertas: 'bg-blue-900/50 text-blue-400 border-blue-700',
    em_andamento: 'bg-green-900/50 text-green-400 border-green-700',
    pausada: 'bg-orange-900/50 text-orange-400 border-orange-700',
    finalizada: 'bg-gold-900/50 text-gold-400 border-gold-700',
    cancelada: 'bg-red-900/50 text-red-400 border-red-700',
  };

  const formatLabels: Record<string, string> = {
    pontos_corridos: 'Pontos Corridos',
    mata_mata: 'Mata-Mata',
    hibrido: 'Híbrido',
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Competições</h1>
        <button className="btn-primary" onClick={() => alert('Modal de criação em implementação')}>
          + Nova Competição
        </button>
      </div>

      <div className="card overflow-hidden">
        {competitions.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhuma competição cadastrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Nome</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Temporada</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Formato</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Período</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {competitions.map((comp) => (
                  <tr key={comp.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-white font-medium">{comp.name}</td>
                    <td className="py-3 px-4 text-gray-300">{comp.season}</td>
                    <td className="py-3 px-4 text-gray-300">{formatLabels[comp.format] || comp.format}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${statusColors[comp.status] || statusColors.planejamento}`}>
                        {statusLabels[comp.status] || comp.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-400 text-xs">
                      {comp.start_date ? new Date(comp.start_date).toLocaleDateString('pt-BR') : '-'}
                      {' → '}
                      {comp.end_date ? new Date(comp.end_date).toLocaleDateString('pt-BR') : '-'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <Link href={`/dashboard/liga/competitions/${comp.id}`} className="text-gold-400 hover:text-gold-300 text-sm">
                        Detalhes
                      </Link>
                      <button className="text-gray-400 hover:text-white text-sm">Editar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}