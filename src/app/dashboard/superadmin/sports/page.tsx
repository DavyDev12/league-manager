'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../../layout';
import { Modal, EmptyState, showToast, ToastContainer, FormField } from '@/components/ui';

type Sport = { id: number; name: string; icon: string | null; created_at: string };
type SportConfig = { id: number; config_key: string; config_value: string; description: string | null };

const DEFAULT_CONFIGS: Record<string, { label: string; description: string }> = {
  players_per_team: { label: 'Jogadores por Equipe', description: 'Quantidade de jogadores em campo' },
  max_substitutes: { label: 'Reservas Máximo', description: 'Quantidade máxima de reservas' },
  match_duration_minutes: { label: 'Duração da Partida (min)', description: 'Tempo total de jogo em minutos' },
  halves: { label: 'Tempos/Períodos', description: 'Número de tempos ou períodos' },
  points_win: { label: 'Pontos por Vitória', description: 'Pontuação para equipe vencedora' },
  points_draw: { label: 'Pontos por Empate', description: 'Pontuação para empate' },
  points_loss: { label: 'Pontos por Derrota', description: 'Pontuação para equipe perdedora' },
  overtime_allowed: { label: 'Prorrogação Permitida', description: 'true/false' },
  max_players_roster: { label: 'Máx. Atletas no Elenco', description: 'Limite de atletas inscritos' },
};

export default function SportsPage() {
  const { token } = useAuth();
  const [sports, setSports] = useState<Sport[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formName, setFormName] = useState('');
  const [configs, setConfigs] = useState<Record<string, string>>({});
  const [detailSport, setDetailSport] = useState<(Sport & { configs: SportConfig[] }) | null>(null);

  async function fetchSports() {
    setLoading(true);
    try {
      const res = await fetch('/api/sports', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { const d = await res.json(); setSports(d.sports); }
    } catch { /* ignore */ }
    setLoading(false);
  }

  useEffect(() => { fetchSports(); }, [token]);

  function openCreate() {
    setEditingId(null);
    setFormName('');
    setConfigs({});
    setModalOpen(true);
  }

  async function openEdit(sport: Sport) {
    setEditingId(sport.id);
    setFormName(sport.name);
    try {
      const res = await fetch(`/api/sports/${sport.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const d = await res.json();
        const cfgMap: Record<string, string> = {};
        (d.configs || []).forEach((c: SportConfig) => { cfgMap[c.config_key] = c.config_value; });
        setConfigs(cfgMap);
      }
    } catch { /* ignore */ }
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = editingId
        ? { name: formName, configs }
        : { name: formName };
      const url = editingId ? `/api/sports/${editingId}` : '/api/sports';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) { showToast(data.error || 'Erro ao salvar', 'error'); return; }
      showToast(editingId ? 'Modalidade atualizada!' : 'Modalidade criada!');
      setModalOpen(false);
      fetchSports();
    } catch { showToast('Erro de conexão', 'error'); }
    setSaving(false);
  }

  async function viewDetails(sport: Sport) {
    try {
      const res = await fetch(`/api/sports/${sport.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const d = await res.json();
        setDetailSport({ ...sport, configs: d.configs || [] });
      }
    } catch { showToast('Erro ao carregar detalhes', 'error'); }
  }

  return (
    <div className="space-y-6">
      <ToastContainer />
      <div>
        <h1 className="text-2xl font-bold text-white">Modalidades Esportivas</h1>
        <p className="text-slate-400 mt-1">Gerencie as modalidades e suas configurações de regras</p>
      </div>

      <div className="flex justify-end">
        <button onClick={openCreate} className="btn-primary px-4 py-2 text-sm">+ Nova Modalidade</button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">Carregando...</div>
      ) : sports.length === 0 ? (
        <EmptyState message="Nenhuma modalidade cadastrada" action={openCreate} actionLabel="Criar primeira modalidade" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {sports.map((s) => (
            <div key={s.id} className="card group hover:border-pitch-500/30 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 bg-pitch-600/20 rounded-lg flex items-center justify-center text-pitch-500 font-bold text-lg">
                  {s.name.charAt(0)}
                </div>
                <span className="text-xs text-slate-500">{new Date(s.created_at).toLocaleDateString('pt-BR')}</span>
              </div>
              <h3 className="text-lg font-semibold text-white mb-1">{s.name}</h3>
              <div className="flex gap-2 mt-4">
                <button onClick={() => viewDetails(s)} className="text-xs text-blue-400 hover:text-blue-300 font-medium">Detalhes</button>
                <button onClick={() => openEdit(s)} className="text-xs text-pitch-500 hover:text-pitch-400 font-medium">Editar</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Editar Modalidade' : 'Nova Modalidade'}>
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Nome da Modalidade *">
            <input required className="input-field" value={formName} onChange={e => setFormName(e.target.value)} placeholder="Ex: Futebol, Basquete" />
          </FormField>

          {editingId && (
            <div className="space-y-3 pt-4 border-t border-slate-800">
              <h4 className="text-sm font-medium text-slate-300">Configurações de Regras</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Object.entries(DEFAULT_CONFIGS).map(([key, meta]) => (
                  <FormField key={key} label={meta.label} hint={meta.description}>
                    <input
                      className="input-field text-sm"
                      value={configs[key] || ''}
                      onChange={e => setConfigs({ ...configs, [key]: e.target.value })}
                      placeholder="—"
                    />
                  </FormField>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-4 border-t border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal open={!!detailSport} onClose={() => setDetailSport(null)} title={`Detalhes: ${detailSport?.name || ''}`}>
        {detailSport && (
          <div className="space-y-4">
            <div>
              <h4 className="text-sm font-medium text-slate-300 mb-2">Configurações de Regras</h4>
              {detailSport.configs.length === 0 ? (
                <p className="text-sm text-slate-500">Nenhuma configuração definida ainda.</p>
              ) : (
                <div className="space-y-2">
                  {detailSport.configs.map((c) => (
                    <div key={c.id} className="flex justify-between items-center py-2 border-b border-slate-800 last:border-0">
                      <div>
                        <span className="text-sm text-white">{DEFAULT_CONFIGS[c.config_key]?.label || c.config_key}</span>
                        {c.description && <p className="text-xs text-slate-500">{c.description}</p>}
                      </div>
                      <span className="text-sm font-mono text-pitch-400 bg-pitch-600/10 px-2 py-0.5 rounded">{c.config_value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}