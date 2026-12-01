export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';

export default async function TeamsPage() {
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
    'SELECT * FROM teams WHERE league_id = ? ORDER BY name',
    [league.id as number]
  );

  const teams = result.rows as Array<{
    id: number;
    name: string;
    short_name: string | null;
    city: string | null;
    founded_year: number | null;
    status: string;
  }>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Equipes</h1>
        <button className="btn-primary" onClick={() => alert('Modal de criação em implementação')}>
          + Nova Equipe
        </button>
      </div>

      <div className="card overflow-hidden">
        {teams.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhuma equipe cadastrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Nome</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Cidade</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Fundação</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((team) => (
                  <tr key={team.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-white font-medium">
                      {team.name}
                      {team.short_name && <span className="text-gray-500 ml-2">({team.short_name})</span>}
                    </td>
                    <td className="py-3 px-4 text-gray-300">{team.city || '-'}</td>
                    <td className="py-3 px-4 text-gray-300">{team.founded_year || '-'}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${
                        team.status === 'active'
                          ? 'bg-green-900/50 text-green-400 border-green-700'
                          : team.status === 'suspended'
                          ? 'bg-red-900/50 text-red-400 border-red-700'
                          : 'bg-gray-900/50 text-gray-400 border-gray-700'
                      }`}>
                        {team.status === 'active' ? 'Ativa' : team.status === 'suspended' ? 'Suspensa' : 'Inativa'}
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