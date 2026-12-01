export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';

export default async function AthletesPage() {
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
    `SELECT a.*, t.name as team_name
     FROM athletes a
     JOIN teams t ON a.team_id = t.id
     WHERE t.league_id = ?
     ORDER BY a.full_name`,
    [league.id as number]
  );

  const athletes = result.rows as Array<{
    id: number;
    full_name: string;
    nickname: string | null;
    position: string;
    jersey_number: number | null;
    preferred_foot: string | null;
    status: string;
    team_name: string;
  }>;

  const statusLabels: Record<string, string> = {
    ativo: 'Ativo',
    lesionado: 'Lesionado',
    suspenso: 'Suspenso',
    transferencia: 'Transferência',
    aposentado: 'Aposentado',
  };

  const statusColors: Record<string, string> = {
    ativo: 'bg-green-900/50 text-green-400 border-green-700',
    lesionado: 'bg-orange-900/50 text-orange-400 border-orange-700',
    suspenso: 'bg-red-900/50 text-red-400 border-red-700',
    transferencia: 'bg-blue-900/50 text-blue-400 border-blue-700',
    aposentado: 'bg-gray-900/50 text-gray-400 border-gray-700',
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Atletas</h1>
        <button className="btn-primary" onClick={() => alert('Modal de criação em implementação')}>
          + Novo Atleta
        </button>
      </div>

      <div className="card overflow-hidden">
        {athletes.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhum atleta cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Nome</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Equipe</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Posição</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Nº</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Pé</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {athletes.map((athlete) => (
                  <tr key={athlete.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-white font-medium">
                      {athlete.full_name}
                      {athlete.nickname && <span className="text-gray-500 ml-2">"{athlete.nickname}"</span>}
                    </td>
                    <td className="py-3 px-4 text-gray-300">{athlete.team_name}</td>
                    <td className="py-3 px-4 text-gray-300">{athlete.position}</td>
                    <td className="py-3 px-4 text-gray-300">{athlete.jersey_number ?? '-'}</td>
                    <td className="py-3 px-4 text-gray-300 capitalize">{athlete.preferred_foot || '-'}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${statusColors[athlete.status] || statusColors.ativo}`}>
                        {statusLabels[athlete.status] || athlete.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button className="text-gold-400 hover:text-gold-300 text-sm">Editar</button>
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