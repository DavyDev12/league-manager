export const dynamic = 'force-dynamic';

import { initDatabase, dbExec } from '@/lib/db';

export default async function SettingsPage() {
  await initDatabase();

  const result = await dbExec('SELECT * FROM system_settings ORDER BY key', []);
  const settings = result.rows as Array<{ key: string; value: string; updated_at: string }>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Configurações do Sistema</h1>

      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Variáveis de Ambiente</h2>
        <div className="space-y-3">
          <SettingRow label="DATABASE_URL" value={process.env.DATABASE_URL ? '✓ Configurado' : '✗ Não configurado'} />
          <SettingRow label="TURSO_AUTH_TOKEN" value={process.env.TURSO_AUTH_TOKEN ? '✓ Configurado' : '✗ Não configurado'} />
          <SettingRow label="JWT_SECRET" value={process.env.JWT_SECRET ? '✓ Configurado' : '✗ Não configurado'} />
          <SettingRow label="SUPERADMIN_EMAIL" value={process.env.SUPERADMIN_EMAIL || 'Não configurado'} />
        </div>
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Configurações Personalizadas</h2>
        {settings.length === 0 ? (
          <p className="text-gray-500">Nenhuma configuração personalizada definida.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-navy-700 bg-navy-800/50">
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Chave</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Valor</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium">Atualizado em</th>
                </tr>
              </thead>
              <tbody>
                {settings.map((setting) => (
                  <tr key={setting.key} className="border-b border-navy-800 last:border-0">
                    <td className="py-3 px-4 text-gold-400 font-mono text-xs">{setting.key}</td>
                    <td className="py-3 px-4 text-gray-300 max-w-md truncate">{setting.value}</td>
                    <td className="py-3 px-4 text-gray-500">
                      {new Date(setting.updated_at).toLocaleString('pt-BR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Informações do Sistema</h2>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-gray-500">Versão Next.js</p>
            <p className="text-white font-mono">15.x</p>
          </div>
          <div>
            <p className="text-gray-500">Banco de Dados</p>
            <p className="text-white font-mono">Turso (LibSQL)</p>
          </div>
          <div>
            <p className="text-gray-500">Ambiente</p>
            <p className="text-white font-mono">{process.env.NODE_ENV || 'development'}</p>
          </div>
          <div>
            <p className="text-gray-500">Deploy Target</p>
            <p className="text-white font-mono">Vercel</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  const isConfigured = value.startsWith('✓');
  return (
    <div className="flex items-center justify-between py-2 border-b border-navy-800 last:border-0">
      <span className="text-gray-400 font-mono text-sm">{label}</span>
      <span className={`text-sm font-medium ${isConfigured ? 'text-green-400' : value.includes('Não') ? 'text-red-400' : 'text-gray-300'}`}>
        {value}
      </span>
    </div>
  );
}