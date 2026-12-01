export const dynamic = 'force-dynamic';

import { initDatabase, dbExec } from '@/lib/db';
import Link from 'next/link';

export default async function LeaguesPage() {
  await initDatabase();

  const result = await dbExec(
    `SELECT l.*, u.name as admin_name
     FROM leagues l
     LEFT JOIN users u ON l.responsible_user_id = u.id
     ORDER BY l.created_at DESC`,
    []
  );

  const leagues = result.rows as Array<{
    id: number;
    name: string;
    short_name: string | null;
    city: string | null;
    state: string | null;
    status: string;
    admin_name: string | null;
    created_at: string;
  }>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Ligas</h1>
        <Link href="/dashboard/superadmin/leagues/new" className="btn-primary">
          + Nova Liga
        </Link>
      </div>

      <div className="card overflow-hidden">
        {leagues.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhuma liga cadastrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Nome</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Cidade/UF</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Admin</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Criado em</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {leagues.map((league) => (
                  <tr key={league.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-white font-medium">
                      {league.name}
                      {league.short_name && <span className="text-gray-500 ml-2">({league.short_name})</span>}
                    </td>
                    <td className="py-3 px-4 text-gray-300">
                      {[league.city, league.state].filter(Boolean).join('/') || '-'}
                    </td>
                    <td className="py-3 px-4 text-gray-300">{league.admin_name || '-'}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={league.status} />
                    </td>
                    <td className="py-3 px-4 text-gray-500">
                      {new Date(league.created_at).toLocaleDateString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/dashboard/superadmin/leagues/${league.id}/edit`}
                        className="text-gold-400 hover:text-gold-300 text-sm"
                      >
                        Editar
                      </Link>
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

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    active: 'bg-green-900/50 text-green-400 border-green-700',
    suspended: 'bg-red-900/50 text-red-400 border-red-700',
    archived: 'bg-gray-900/50 text-gray-400 border-gray-700',
  };

  const labels: Record<string, string> = {
    active: 'Ativa',
    suspended: 'Suspensa',
    archived: 'Arquivada',
  };

  return (
    <span className={`px-2 py-1 rounded text-xs font-medium border ${colors[status] || colors.active}`}>
      {labels[status] || status}
    </span>
  );
}