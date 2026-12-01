export const dynamic = 'force-dynamic';

import { initDatabase, dbExec, getAuditLogs } from '@/lib/db';

export default async function SuperadminDashboardPage() {
 await initDatabase();

 const [leaguesResult, usersResult, teamsResult, athletesResult, competitionsResult] = await Promise.all([
 dbExec('SELECT COUNT(*) as count FROM leagues', []),
 dbExec('SELECT COUNT(*) as count FROM users', []),
 dbExec('SELECT COUNT(*) as count FROM teams', []),
 dbExec('SELECT COUNT(*) as count FROM athletes', []),
 dbExec('SELECT COUNT(*) as count FROM competitions', []),
 ]);

 const stats = {
 leagues: Number((leaguesResult.rows[0] as Record<string, unknown>)?.count ?? 0),
 users: Number((usersResult.rows[0] as Record<string, unknown>)?.count ?? 0),
 teams: Number((teamsResult.rows[0] as Record<string, unknown>)?.count ?? 0),
 athletes: Number((athletesResult.rows[0] as Record<string, unknown>)?.count ?? 0),
 competitions: Number((competitionsResult.rows[0] as Record<string, unknown>)?.count ?? 0),
 };

 const auditLogs = await getAuditLogs(10);

 return (
 <div className="space-y-6">
 <h1 className="text-2xl font-bold text-white">Dashboard Superadmin</h1>

 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
 <StatCard label="Ligas" value={stats.leagues} icon="🏆" />
 <StatCard label="Usuários" value={stats.users} icon="👥" />
 <StatCard label="Equipes" value={stats.teams} icon="🛡️" />
 <StatCard label="Atletas" value={stats.athletes} icon="🏃" />
 <StatCard label="Competições" value={stats.competitions} icon="🏟️" />
 </div>

 <div className="card">
 <h2 className="text-lg font-semibold text-white mb-4">Atividade Recente</h2>
 {auditLogs.length === 0 ? (
 <p className="text-gray-500">Nenhuma atividade registrada.</p>
 ) : (
 <div className="overflow-x-auto">
 <table className="w-full text-sm">
 <thead>
 <tr className="border-b border-navy-700">
 <th className="text-left py-3 px-4 text-gray-400 font-medium">Usuário</th>
 <th className="text-left py-3 px-4 text-gray-400 font-medium">Ação</th>
 <th className="text-left py-3 px-4 text-gray-400 font-medium">Entidade</th>
 <th className="text-left py-3 px-4 text-gray-400 font-medium">Detalhes</th>
 <th className="text-left py-3 px-4 text-gray-400 font-medium">Data</th>
 </tr>
 </thead>
 <tbody>
 {auditLogs.map((log) => (
 <tr key={log.id} className="border-b border-navy-800 last:border-0">
 <td className="py-3 px-4 text-gray-300">{(log as unknown as Record<string, unknown>).user_name as string}</td>
 <td className="py-3 px-4 text-gold-400 font-medium">{log.action}</td>
 <td className="py-3 px-4 text-gray-300">{log.entity_type}</td>
 <td className="py-3 px-4 text-gray-400 max-w-xs truncate">{log.details || '-'}</td>
 <td className="py-3 px-4 text-gray-500">
 {new Date(log.created_at).toLocaleString('pt-BR')}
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

function StatCard({ label, value, icon }: { label: string; value: number; icon: string }) {
 return (
 <div className="card flex items-center gap-4">
 <div className="w-12 h-12 rounded-lg bg-navy-800 flex items-center justify-center text-2xl">
 {icon}
 </div>
 <div>
 <p className="text-gray-400 text-sm">{label}</p>
 <p className="text-2xl font-bold text-white">{value}</p>
 </div>
 </div>
 );
}