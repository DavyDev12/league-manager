'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../../layout';
import { StatusBadge, Modal, FilterBar, Pagination, EmptyState, showToast, ToastContainer, FormField } from '@/components/ui';

type Athlete = {
  id: number; name: string; sport_name: string | null; photo_url: string | null;
  birth_date: string | null; document: string | null; origin_city: string | null;
  phone: string | null; team_id: number | null; league_id: number;
  jersey_number: number | null; position: string | null; dominant_foot: string | null;
  status: string; created_at: string; team_name: string | null; league_name: string;
};

type Team = { id: number; name: string };

export default function AthletesPage() {
  const { token } = useAuth();
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [leagueId, setLeagueId] = useState<string>('');
  const [userLeagues, setUserLeagues] = useState<Array<{ id: number; name: string }>>([]);

  const [form, setForm] = useState({
    name: '', sport_name: '', birth_date: '', document: '', origin_city: '',
    phone: '', team_id: '', jersey_number: '', position: '', dominant_foot: '',
  });

  useEffect(() => {
    async function loadLeagues() {
      if (!token) return;
      const res = await fetch('/api/dashboard/stats', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        const leagues = data.leagues || [];
        setUserLeagues(leagues);
        if (leagues.length === 1) setLeagueId(String(leagues[0].id));
      }
    }
    loadLeagues();
  }, [token]);

  useEffect(() => {
    async function loadTeams() {
      if (!token || !leagueId) return;
      const res = await fetch(`/api/teams?league_id=${leagueId}&pageSize=100`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { const d = await res.json(); setTeams(d.data || []); }
    }
    loadTeams();
  }, [token, leagueId]);

  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      if (leagueId) params.set('league_id', leagueId);
      const res = await fetch(`/api/athletes?${params}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { const data = await res.json(); setAthletes(data.data); setTotal(data.total); }
    } catch { /* ignore */ }
    setLoading(false);
  }, [token, page, search, statusFilter, leagueId]);

  useEffect(() => { fetchAthletes(); }, [fetchAthletes]);

  function openCreate() {
    setEditingId(null);
    setForm({ name: '', sport_name: '', birth_date: '', document: '', origin_city: '', phone: '', team_id: '', jersey_number: '', position: '', dominant_foot: '' });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!leagueId && userLeagues.length > 0) { showToast('Selecione uma liga', 'error'); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        league_id: editingId ? undefined : Number(leagueId),
        team_id: form.team_id ? Number(form.team_id) : null,
        jersey_number: form.jersey_number ? Number(form.jersey_number) : null,
        dominant_foot: form.dominant_foot || null,
      };
      const url = editingId ? `/api/athletes/${editingId}` : '/api/athletes';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) { showToast(data.error || 'Erro ao salvar', 'error'); return; }
      showToast(editingId ? 'Atleta atualizado!' : 'Atleta cadastrado!');
      setModalOpen(false);
      fetchAthletes();
    } catch { showToast('Erro de conexão', 'error'); }
    setSaving(false);
  }

  async function toggleStatus(athlete: Athlete) {
    const newStatus = athlete.status === 'active' ? 'suspended' : 'active';
    const res = await fetch(`/api/athletes/${athlete.id}`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) { showToast(`Atleta ${newStatus === 'active' ? 'ativado' : 'suspenso'}!`); fetchAthletes(); }
    else { const d = await res.json(); showToast(d.error || 'Erro', 'error'); }
  }

  return (
    <div className="space-y-6">
      <ToastContainer />
      <div>
        <h1 className="text-2xl font-bold text-white">Gestão de Atletas</h1>
        <p className="text-slate-400 mt-1">Cadastre e gerencie os atletas da sua liga</p>
      </div>

      {userLeagues.length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {userLeagues.map(l => (
            <button key={l.id} onClick={() => { setLeagueId(String(l.id)); setPage(1); }}
              className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${leagueId === String(l.id) ? 'bg-pitch-600/20 border-pitch-500 text-pitch-400' : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600'}`}>
              {l.name}
            </button>
          ))}
        </div>
      )}

      <FilterBar
        search={search} onSearchChange={(v) => { setSearch(v); setPage(1); }}
        filters={[{ key: 'status', label: 'Status', value: statusFilter,
          options: [{ value: 'active', label: 'Ativo' }, { value: 'injured', label: 'Lesionado' }, { value: 'suspended', label: 'Suspenso' }, { value: 'free_agent', label: 'Free Agent' }, { value: 'retired', label: 'Aposentado' }] }]}
        onFilterChange={(k, v) => { setStatusFilter(v); setPage(1); }}
        onAdd={openCreate} addLabel="+ Novo Atleta"
      />

      {loading ? (
        <div className="text-center py-12 text-slate-400">Carregando...</div>
      ) : athletes.length === 0 ? (
        <EmptyState message="Nenhum atleta encontrado" action={openCreate} actionLabel="Cadastrar primeiro atleta" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-slate-400 border-b border-slate-700">
              <tr>
                <th className="pb-3 pr-4">Nome</th>
                <th className="pb-3 pr-4">Equipe</th>
                <th className="pb-3 pr-4">Posição</th>
                <th className="pb-3 pr-4">Camisa</th>
                <th className="pb-3 pr-4">Status</th>
                <th className="pb-3">Ações</th>
              </tr>
            </thead>
            <tbody className="text-slate-300">
              {athletes.map((a) => (
                <tr key={a.id} className="border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors">
                  <td className="py-3 pr-4">
                    <div className="font-medium text-white">{a.name}</div>
                    {a.sport_name && <div className="text-xs text-slate-500">{a.sport_name}</div>}
                  </td>
                  <td className="py-3 pr-4 text-slate-400">{a.team_name || <span className="text-slate-600 italic">Sem equipe</span>}</td>
                  <td className="py-3 pr-4 text-slate-400">{a.position || '—'}</td>
                  <td className="py-3 pr-4 text-slate-400">{a.jersey_number ?? '—'}</td>
                  <td className="py-3 pr-4"><StatusBadge status={a.status} /></td>
                  <td className="py-3">
                    <div className="flex gap-2">
                      <button onClick={() => { setEditingId(a.id); setForm({ name: a.name, sport_name: a.sport_name || '', birth_date: a.birth_date || '', document: a.document || '', origin_city: a.origin_city || '', phone: a.phone || '', team_id: a.team_id ? String(a.team_id) : '', jersey_number: a.jersey_number ? String(a.jersey_number) : '', position: a.position || '', dominant_foot: a.dominant_foot || '' }); setModalOpen(true); }} className="text-pitch-500 hover:text-pitch-400 text-xs font-medium">Editar</button>
                      <button onClick={() => toggleStatus(a)} className={`text-xs font-medium ${a.status === 'active' ? 'text-red-400 hover:text-red-300' : 'text-green-400 hover:text-green-300'}`}>
                        {a.status === 'active' ? 'Suspender' : 'Ativar'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} totalPages={Math.ceil(total / 20)} onPageChange={setPage} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Editar Atleta' : 'Novo Atleta'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Nome Completo *"><input required className="input-field" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></FormField>
            <FormField label="Nome Esportivo"><input className="input-field" value={form.sport_name} onChange={e => setForm({ ...form, sport_name: e.target.value })} /></FormField>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <FormField label="Data de Nascimento"><input type="date" className="input-field" value={form.birth_date} onChange={e => setForm({ ...form, birth_date: e.target.value })} /></FormField>
            <FormField label="Documento (CPF/RG)" hint="Usado para validar duplicidade"><input className="input-field" value={form.document} onChange={e => setForm({ ...form, document: e.target.value })} /></FormField>
            <FormField label="Cidade de Origem"><input className="input-field" value={form.origin_city} onChange={e => setForm({ ...form, origin_city: e.target.value })} /></FormField>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <FormField label="Telefone"><input className="input-field" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></FormField>
            <FormField label="Equipe">
              <select className="input-field" value={form.team_id} onChange={e => setForm({ ...form, team_id: e.target.value })}>
                <option value="">Sem equipe (Free Agent)</option>
                {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </FormField>
            <FormField label="Número de Camisa"><input type="number" className="input-field" min={0} max={999} value={form.jersey_number} onChange={e => setForm({ ...form, jersey_number: e.target.value })} /></FormField>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Posição / Função"><input className="input-field" placeholder="Ex: Goleiro, Atacante, Armador" value={form.position} onChange={e => setForm({ ...form, position: e.target.value })} /></FormField>
            <FormField label="Pé Dominante">
              <select className="input-field" value={form.dominant_foot} onChange={e => setForm({ ...form, dominant_foot: e.target.value })}>
                <option value="">Não se aplica</option>
                <option value="right">Destro</option>
                <option value="left">Canhoto</option>
                <option value="both">Ambos</option>
              </select>
            </FormField>
          </div>
          <div className="flex gap-3 pt-4 border-t border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}