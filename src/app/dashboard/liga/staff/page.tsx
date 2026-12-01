export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';

export default async function StaffPage() {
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
    `SELECT s.*, t.name as team_name
     FROM staff s
     JOIN teams t ON s.team_id = t.id
     WHERE t.league_id = ?
     ORDER BY s.full_name`,
    [league.id as number]
  );

  const staffMembers = result.rows as Array<{
    id: number;
    full_name: string;
    role: string;
    category: string;
    start_date: string | null;
    end_date: string | null;
    status: string;
    team_name: string;
  }>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Staff</h1>
        <button className="btn-primary" onClick={() => alert('Modal de criação em implementação')}>
          + Novo Membro
        </button>
      </div>

      <div className="card overflow-hidden">
        {staffMembers.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhum membro de staff cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Nome</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Equipe</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Cargo</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Categoria</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Período</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {staffMembers.map((member) => (
                  <tr key={member.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-white font-medium">{member.full_name}</td>
                    <td className="py-3 px-4 text-gray-300">{member.team_name}</td>
                    <td className="py-3 px-4 text-gray-300">{member.role}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${
                        member.category === 'dirigente'
                          ? 'bg-purple-900/50 text-purple-400 border-purple-700'
                          : 'bg-cyan-900/50 text-cyan-400 border-cyan-700'
                      }`}>
                        {member.category === 'dirigente' ? 'Dirigente' : 'Comissão Técnica'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-400 text-xs">
                      {member.start_date ? new Date(member.start_date).toLocaleDateString('pt-BR') : '-'}
                      {' → '}
                      {member.end_date ? new Date(member.end_date).toLocaleDateString('pt-BR') : 'Atual'}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${
                        member.status === 'active'
                          ? 'bg-green-900/50 text-green-400 border-green-700'
                          : 'bg-gray-900/50 text-gray-400 border-gray-700'
                      }`}>
                        {member.status === 'active' ? 'Ativo' : 'Inativo'}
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