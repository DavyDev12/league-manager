export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';

export default async function ReportsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin_liga') {
    redirect('/dashboard');
  }

  await initDatabase();

  const leagueResult = await dbExec(
    'SELECT id, name FROM leagues WHERE responsible_user_id = ? LIMIT 1',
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

  const reportTypes = [
    { id: 'teams', label: 'Equipes', description: 'Lista completa de equipes com status e dados', icon: '🛡️' },
    { id: 'athletes', label: 'Atletas', description: 'Relatório de atletas por equipe com status', icon: '🏃' },
    { id: 'competitions', label: 'Competições', description: 'Resumo de competições e status', icon: '🏟️' },
    { id: 'transfers', label: 'Transferências', description: 'Histórico de transferências por período', icon: '🔄' },
    { id: 'financial', label: 'Financeiro', description: 'Valores de transferências e taxas', icon: '💰' },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Relatórios</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {reportTypes.map((report) => (
          <div key={report.id} className="card hover:border-gold-500/50 transition-colors cursor-pointer group">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-lg bg-navy-800 flex items-center justify-center text-2xl group-hover:bg-gold-500/10 transition-colors">
                {report.icon}
              </div>
              <div className="flex-1">
                <h3 className="text-white font-semibold">{report.label}</h3>
                <p className="text-gray-400 text-sm mt-1">{report.description}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                className="btn-secondary text-xs flex-1"
                onClick={() => alert(`Preview JSON do relatório "${report.label}" em implementação`)}
              >
                Preview JSON
              </button>
              <button
                className="btn-primary text-xs flex-1"
                onClick={() => alert(`Export CSV do relatório "${report.label}" em implementação`)}
              >
                Exportar CSV
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Informações da Liga</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-gray-500">Nome</p>
            <p className="text-white">{league.name as string}</p>
          </div>
          <div>
            <p className="text-gray-500">ID</p>
            <p className="text-white font-mono">{league.id as number}</p>
          </div>
          <div>
            <p className="text-gray-500">Gerado em</p>
            <p className="text-white">{new Date().toLocaleString('pt-BR')}</p>
          </div>
          <div>
            <p className="text-gray-500">Formato</p>
            <p className="text-white">CSV / JSON</p>
          </div>
        </div>
      </div>
    </div>
  );
}