export const dynamic = 'force-dynamic';

import { initDatabase, getAuditLogs } from '@/lib/db';

export default async function AuditPage() {
  await initDatabase();
  const logs = await getAuditLogs(100);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Log de Auditoria</h1>

      <div className="card overflow-hidden">
        {logs.length === 0 ? (
          <p className="text-gray-500 text-center py-8">Nenhum registro de auditoria.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Data/Hora</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Usuário</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Ação</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Entidade</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">ID</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Detalhes</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} className="border-b border-navy-800 last:border-0 hover:bg-navy-800/30">
                    <td className="py-3 px-4 text-gray-500 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-white font-medium">
                      {(log as unknown as Record<string, unknown>).user_name as string}
                    </td>
                    <td className="py-3 px-4 text-gold-400 font-mono text-xs">{log.action}</td>
                    <td className="py-3 px-4 text-gray-300">{log.entity_type}</td>
                    <td className="py-3 px-4 text-gray-500 font-mono text-xs">{log.entity_id ?? '-'}</td>
                    <td className="py-3 px-4 text-gray-400 max-w-xs truncate" title={log.details || ''}>
                      {log.details || '-'}
                    </td>
                    <td className="py-3 px-4 text-gray-500 font-mono text-xs">{log.ip_address || '-'}</td>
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