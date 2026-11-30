'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../../layout';
import { StatusBadge, Modal, FilterBar, Pagination, EmptyState, showToast, ToastContainer, FormField } from '@/components/ui';

type Team = {
 id: number; name: string; short_name: string | null; shield_url: string | null;
 league_id: number; city: string | null; neighborhood: string | null; founded_year: number | null;
 president_name: string | null; responsible_name: string | null; phone: string | null;
 email: string | null; colors: string | null; notes: string | null; status: string;
 created_at: string; league_name: string;
};

export default function TeamsPage() {
 const { token, user } = useAuth();
 const [teams, setTeams] = useState<Team[]>([]);
 const [total, setTotal] = useState(0);
 const [page, setPage] = useState(1);
 const [search, setSearch] = useState('');
 const [statusFilter, setStatusFilter] = useState('');
 const [loading, setLoading] = useState(true);
 const [modalOpen, setModalOpen] = useState(false);
 const [editingId, setEditingId] = useState<number | null>(null);
 const [saving, setSaving] = useState(false);

 const [form, setForm] = useState({
 name: '', short_name: '', city: '', neighborhood: '', founded_year: '',
 president_name: '', responsible_name: '', phone: '', email: '', colors: '', notes: '',
 });

 // For admin_liga, we need to know their leagues to filter
 const [leagueId, setLeagueId] = useState<string>('');
 const [userLeagues, setUserLeagues] = useState<Array<{ id: number; name: string }>>([]);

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

 const fetchTeams = useCallback(async () => {
 setLoading(true);
 try {
 const params = new URLSearchParams({ page: String(page), pageSize: '20' });
 if (search) params.set('search', search);
 if (statusFilter) params.set('status', statusFilter);
 if (leagueId) params.set('league_id', leagueId);
 const res = await fetch(`/api/teams?${params}`, { headers: { Authorization: `Bearer ${token}` } });
 if (res.ok) { const data = await res.json(); setTeams(data.data); setTotal(data.total); }
 } catch { /* ignore */ }
 setLoading(false);
 }, [token, page, search, statusFilter, leagueId]);

 useEffect(() => { fetchTeams(); }, [fetchTeams]);

 function openCreate() {
 setEditingId(null);
 setForm({ name: '', short_name: '', city: '', neighborhood: '', founded_year: '', president_name: '', responsible_name: '', phone: '', email: '', colors: '', notes: '' });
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
 founded_year: form.founded_year ? Number(form.founded_year) : null,
 };
 const url = editingId ? `/api/teams/${editingId}` : '/api/teams';
 const method = editingId ? 'PATCH' : 'POST';
 const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 const data = await res.json();
 if (!res.ok) { showToast(data.error || 'Erro ao salvar', 'error'); return; }
 showToast(editingId ? 'Equipe atualizada!' : 'Equipe criada!');
 setModalOpen(false);
 fetchTeams();
 } catch { showToast('Erro de conexão', 'error'); }
 setSaving(false);
 }

 async function toggleStatus(team: Team) {
 const newStatus = team.status === 'active' ? 'suspended' : 'active';
 const res = await fetch(`/api/teams/${team.id}`, {
 method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
 body: JSON.stringify({ status: newStatus }),
 });
 if (res.ok) { showToast(`Equipe ${newStatus === 'active' ? 'ativada' : 'suspensa'}!`); fetchTeams(); }
 else { const d = await res.json(); showToast(d.error || 'Erro', 'error'); }
 }

 return (
 <div className="space-y-6">
 <ToastContainer />
 <div>
 <h1 className="text-2xl font-bold text-white">Gestão de Equipes</h1>
 <p className="text-slate-400 mt-1">Cadastre e gerencie as equipes da sua liga</p>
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
 options: [{ value: 'active', label: 'Ativa' }, { value: 'suspended', label: 'Suspensa' }, { value: 'archived', label: 'Arquivada' }] }]}
 onFilterChange={(k, v) => { setStatusFilter(v); setPage(1); }}
 onAdd={openCreate} addLabel="+ Nova Equipe"
 />

 {loading ? (
 <div className="text-center py-12 text-slate-400">Carregando...</div>
 ) : teams.length === 0 ? (
 <EmptyState message="Nenhuma equipe encontrada" action={openCreate} actionLabel="Criar primeira equipe" />
 ) : (
 <div className="card overflow-x-auto">
 <table className="w-full text-sm text-left">
 <thead className="text-slate-400 border-b border-slate-700">
 <tr>
 <th className="pb-3 pr-4">Equipe</th>
 <th className="pb-3 pr-4">Cidade/Bairro</th>
 <th className="pb-3 pr-4">Fundação</th>
 <th className="pb-3 pr-4">Presidente</th>
 <th className="pb-3 pr-4">Status</th>
 <th className="pb-3">Ações</th>
 </tr>
 </thead>
 <tbody className="text-slate-300">
 {teams.map((t) => (
 <tr key={t.id} className="border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors">
 <td className="py-3 pr-4">
 <div className="font-medium text-white">{t.name}</div>
 {t.short_name && <div className="text-xs text-slate-500">{t.short_name}</div>}
 </td>
 <td className="py-3 pr-4 text-slate-400">{[t.city, t.neighborhood].filter(Boolean).join(', ') || '—'}</td>
 <td className="py-3 pr-4 text-slate-400">{t.founded_year || '—'}</td>
 <td className="py-3 pr-4 text-slate-400">{t.president_name || '—'}</td>
 <td className="py-3 pr-4"><StatusBadge status={t.status} /></td>
 <td className="py-3">
 <div className="flex gap-2">
 <button onClick={() => { setEditingId(t.id); setForm({ name: t.name, short_name: t.short_name || '', city: t.city || '', neighborhood: t.neighborhood || '', founded_year: t.founded_year ? String(t.founded_year) : '', president_name: t.president_name || '', responsible_name: t.responsible_name || '', phone: t.phone || '', email: t.email || '', colors: t.colors || '', notes: t.notes || '' }); setModalOpen(true); }} className="text-pitch-500 hover:text-pitch-400 text-xs font-medium">Editar</button>
 <button onClick={() => toggleStatus(t)} className={`text-xs font-medium ${t.status === 'active' ? 'text-red-400 hover:text-red-300' : 'text-green-400 hover:text-green-300'}`}>
 {t.status === 'active' ? 'Suspender' : 'Ativar'}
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

 <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Editar Equipe' : 'Nova Equipe'}>
 <form onSubmit={handleSave} className="space-y-4">
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <FormField label="Nome *"><input required className="input-field" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></FormField>
 <FormField label="Nome Abreviado"><input className="input-field" maxLength={20} value={form.short_name} onChange={e => setForm({ ...form, short_name: e.target.value })} /></FormField>
 </div>
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 <FormField label="Cidade"><input className="input-field" value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></FormField>
 <FormField label="Bairro/Região"><input className="input-field" value={form.neighborhood} onChange={e => setForm({ ...form, neighborhood: e.target.value })} /></FormField>
 <FormField label="Ano de Fundação"><input type="number" className="input-field" min={1900} max={2100} value={form.founded_year} onChange={e => setForm({ ...form, founded_year: e.target.value })} /></FormField>
 </div>
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <FormField label="Presidente"><input className="input-field" value={form.president_name} onChange={e => setForm({ ...form, president_name: e.target.value })} /></FormField>
 <FormField label="Responsável"><input className="input-field" value={form.responsible_name} onChange={e => setForm({ ...form, responsible_name: e.target.value })} /></FormField>
 </div>
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 <FormField label="Telefone"><input className="input-field" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></FormField>
 <FormField label="Email"><input type="email" className="input-field" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></FormField>
 <FormField label="Cores Oficiais"><input className="input-field" placeholder="Ex: Azul e Branco" value={form.colors} onChange={e => setForm({ ...form, colors: e.target.value })} /></FormField>
 </div>
 <FormField label="Observações"><textarea className="input-field min-h-[60px]" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></FormField>
 <div className="flex gap-3 pt-4 border-t border-slate-800">
 <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
 <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Salvando...' : 'Salvar'}</button>
 </div>
 </form>
 </Modal>
 </div>
 );
}