export const dynamic = 'force-dynamic';

import { initDatabase, dbExec } from '@/lib/db';

export default async function UsersPage() {
  await initDatabase();

  const result = await dbExec(
    'SELECT id, email, name, role, status, last_login_at, created_at FROM users ORDER BY created_at DESC',
    []
  );

  const users = result.rows as Array<{
    id: number;
    email: string;
    name: string;
    role: string;
    status: string;
    last_login_at: string | null;
    created_at: string;
  }>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Usuários</h1>
        <button className="btn-primary" onClick={() => alert('Modal de criação em implementação')}>
          + Novo Usuário
        </button>
      </div>

      <div className="card overflow-hidden">
        {users.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhum usuário cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Nome</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Email</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Role</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Status</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Último Login</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-white font-medium">{u.name}</td>
                    <td className="py-3 px-4 text-gray-300">{u.email}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${
                        u.role === 'superadmin'
                          ? 'bg-gold-900/50 text-gold-400 border-gold-700'
                          : 'bg-blue-900/50 text-blue-400 border-blue-700'
                      }`}>
                        {u.role === 'superadmin' ? 'Super Admin' : 'Admin Liga'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium border ${
                        u.status === 'active'
                          ? 'bg-green-900/50 text-green-400 border-green-700'
                          : 'bg-red-900/50 text-red-400 border-red-700'
                      }`}>
                        {u.status === 'active' ? 'Ativo' : 'Suspenso'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-500">
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleString('pt-BR') : '-'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button className="text-gold-400 hover:text-gold-300 text-sm">Editar</button>
                      <button className="text-red-400 hover:text-red-300 text-sm">Suspender</button>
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