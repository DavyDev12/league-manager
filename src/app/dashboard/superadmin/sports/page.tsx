export const dynamic = 'force-dynamic';

import { initDatabase, dbExec } from '@/lib/db';

export default async function SportsPage() {
  await initDatabase();

  const result = await dbExec('SELECT * FROM sports ORDER BY name', []);
  const sports = result.rows as Array<{
    id: number;
    name: string;
    slug: string;
    rules_config: string | null;
    created_at: string;
  }>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Modalidades Esportivas</h1>
        <button className="btn-primary" onClick={() => alert('Modal de criação em implementação')}>
          + Nova Modalidade
        </button>
      </div>

      <div className="card overflow-hidden">
        {sports.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhuma modalidade cadastrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Nome</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Slug</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Regras</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Criado em</th>
                  <th className="text-right py-3 px-4 text-gray-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {sports.map((sport) => (
                  <tr key={sport.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-white font-medium">{sport.name}</td>
                    <td className="py-3 px-4 text-gray-300 font-mono text-xs">{sport.slug}</td>
                    <td className="py-3 px-4 text-gray-400">
                      {sport.rules_config ? 'Configurado' : '-'}
                    </td>
                    <td className="py-3 px-4 text-gray-500">
                      {new Date(sport.created_at).toLocaleDateString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right">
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