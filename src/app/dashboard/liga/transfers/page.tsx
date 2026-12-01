export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';

export default async function TransfersPage() {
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
    `SELECT tr.*, a.full_name as athlete_name,
            ft.name as from_team_name, tt.name as to_team_name,
            u.name as approved_by_name
     FROM transfers tr
     JOIN athletes a ON tr.athlete_id = a.id
     JOIN teams ft ON tr.from_team_id = ft.id
     JOIN teams tt ON tr.to_team_id = tt.id
     LEFT JOIN users u ON tr.approved_by = u.id
     WHERE ft.league_id = ? OR tt.league_id = ?
     ORDER BY tr.created_at DESC`,
    [league.id as number, league.id as number]
  );

  const transfers = result.rows as Array<{
    id: number;
    athlete_name: string;
    from_team_name: string;
    to_team_name: string;
    transfer_date: string;
    type: string;
    fee: number | null;
    status: string;
    approved_by_name: string | null;
    notes: string | null;
    created_at: string;
  }>;

  const statusLabels: Record<string, string> = {
    pendente: 'Pendente',
    aprovada: 'Aprovada',
    rejeitada: 'Rejeitada',
  };

  const statusColors: Record<string, string> = {
    pendente: 'bg-yellow-900/50 text-yellow-400 border-yellow-700',
    aprovada: 'bg-green-900/50 text-green-400 border-green-700',
    rejeitada: 'bg-red-900/50 text-red-400 border-red-700',
  };

  const typeLabels: Record<string, string> = {
    definitiva: 'Definitiva',
    emprestimo: 'Empréstimo',
    livre: 'Livre',
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Transferências</h1>
        <button className="btn-primary" onClick={() => alert('Modal de criação em implementação')}>
          + Nova Transferência
        </button>
      </div>

      <div className="card overflow-hidden">
        {transfers.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhuma transferência registrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Atleta</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">De</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Para</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Tipo</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Data</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Valor</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((transfer) => (
                  <tr key={transfer.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-white font-medium">{transfer.athlete_name}</td>
                    <td className="py-3 px-4 text-gray-300">{transfer.from_team_name}</td>
                    <td className="py-3 px-4 text-gray-300">{transfer.to_team_name}</td>
                    <td className="py-3 px-4 text-gray-300">{typeLabels[transfer.type] || transfer.type}</td>
                    <td className="py-3 px-4 text-gray-400">
                      {new Date(transfer.transfer_date).toLocaleDateString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-gray-300">
                      {transfer.fee ? `R$ ${transfer.fee.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '-'}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${statusColors[transfer.status] || statusColors.pendente}`}>
                        {statusLabels[transfer.status] || transfer.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {transfer.status === 'pendente' && (
                        <>
                          <button className="text-green-400 hover:text-green-300 text-sm">Aprovar</button>
                          <button className="text-red-400 hover:text-red-300 text-sm">Rejeitar</button>
                        </>
                      )}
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