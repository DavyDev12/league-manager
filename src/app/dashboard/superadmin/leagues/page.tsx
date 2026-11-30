'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../../layout';
import { StatusBadge, Modal, FilterBar, Pagination, EmptyState, showToast, ToastContainer, FormField } from '@/components/ui';

type League = {
 id: number;
 name: string;
 short_name: string | null;
 logo_url: string | null;
 description: string | null;
 city: string | null;
 state: string | null;
 country: string | null;
 contact_person: string | null;
 contact_phone: string | null;
 contact_email: string | null;
 responsible_user_id: number | null;
 status: string;
 created_at: string;
 updated_at: string;
 responsible_name: string | null;
};

type Sport = { id: number; name: string };

export default function LeaguesPage() {
 const { token } = useAuth();
 const [leagues, setLeagues] = useState<League[]>([]);
 const [total, setTotal] = useState(0);
 const [page, setPage] = useState(1);
 const [search, setSearch] = useState('');
 const [statusFilter, setStatusFilter] = useState('');
 const [loading, setLoading] = useState(true);
 const [modalOpen, setModalOpen] = useState(false);
 const [editingId, setEditingId] = useState<number | null>(null);
 const [sports, setSports] = useState<Sport[]>([]);
 const [selectedSports, setSelectedSports] = useState<number[]>([]);

 // Form state
 const [form, setForm] = useState({
 name: '', short_name: '', description: '', city: '', state: '', country: 'Brasil',
 contact_person: '', contact_phone: '', contact_email: '', responsible_user_id: '',
 });
 const [saving, setSaving] = useState(false);

 const fetchLeagues = useCallback(async () => {
 setLoading(true);
 try {
 const params = new URLSearchParams({ page: String(page), pageSize: '20' });
 if (search) params.set('search', search);
 if (statusFilter) params.set('status', statusFilter);
 const res = await fetch(`/api/leagues?${params}`, { headers: { Authorization: `Bearer ${token}` } });
 if (res.ok) {
 const data = await res.json();
 setLeagues(data.data);
 setTotal(data.total);
 }
 } catch { /* ignore */ }
 setLoading(false);
 }, [token, page, search, statusFilter]);

 useEffect(() => { fetchLeagues(); }, [fetchLeagues]);

 useEffect(() => {
 async function loadSports() {
 const res = await fetch('/api/sports', { headers: { Authorization: `Bearer ${token}` } });
 if (res.ok) { const d = await res.json(); setSports(d.sports); }
 }
 if (token) loadSports();
 }, [token]);

 function openCreate() {
 setEditingId(null);
 setForm({ name: '', short_name: '', description: '', city: '', state: '', country: 'Brasil', contact_person: '', contact_phone: '', contact_email: '', responsible_user_id: '' });
 setSelectedSports([]);
 setModalOpen(true);
 }

 async function handleSave(e: React.FormEvent) {
 e.preventDefault();
 setSaving(true);
 try {
 const payload = {
 ...form,
 responsible_user_id: form.responsible_user_id ? Number(form.responsible_user_id) : null,
 sport_ids: selectedSports.length > 0 ? selectedSports : undefined,
 };
 const url = editingId ? `/api/leagues/${editingId}` : '/api/leagues';
 const method = editingId ? 'PATCH' : 'POST';
 const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 const data = await res.json();
 if (!res.ok) { showToast(data.error || 'Erro ao salvar', 'error'); return; }
 showToast(editingId ? 'Liga atualizada!' : 'Liga criada!');
 setModalOpen(false);
 fetchLeagues();
 } catch { showToast('Erro de conexão', 'error'); }
 setSaving(false);
 }

 async function toggleStatus(league: League) {
 const newStatus = league.status === 'active' ? 'suspended' : 'active';
 const res = await fetch(`/api/leagues/${league.id}`, {
 method: 'PATCH',
 headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
 body: JSON.stringify({ status: newStatus }),
 });
 if (res.ok) { showToast(`Liga ${newStatus === 'active' ? 'ativada' : 'suspensa'}!`); fetchLeagues(); }
 else { const d = await res.json(); showToast(d.error || 'Erro', 'error'); }
 }

 function toggleSport(id: number) {
 setSelectedSports(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]);
 }

 return (
 <div className="space-y-6">
 <ToastContainer />
 <div>
 <h1 className="text-2xl font-bold text-white">Gestão de Ligas</h1>
 <p className="text-slate-400 mt-1">Cadastre e gerencie todas as ligas da plataforma</p>
 </div>

 <FilterBar
 search={search}
 onSearchChange={(v) => { setSearch(v); setPage(1); }}
 filters={[{
 key: 'status', label: 'Status', value: statusFilter,
 options: [{ value: 'active', label: 'Ativa' }, { value: 'suspended', label: 'Suspensa' }, { value: 'archived', label: 'Arquivada' }],
 }]}
 onFilterChange={(k, v) => { setStatusFilter(v); setPage(1); }}
 onAdd={openCreate}
 addLabel="+ Nova Liga"
 />

 {loading ? (
 <div className="text-center py-12 text-slate-400">Carregando...</div>
 ) : leagues.length === 0 ? (
 <EmptyState message="Nenhuma liga encontrada" action={openCreate} actionLabel="Criar primeira liga" />
 ) : (
 <div className="card overflow-x-auto">
 <table className="w-full text-sm text-left">
 <thead className="text-slate-400 border-b border-slate-700">
 <tr>
 <th className="pb-3 pr-4">Nome</th>
 <th className="pb-3 pr-4">Cidade/UF</th>
 <th className="pb-3 pr-4">Responsável</th>
 <th className="pb-3 pr-4">Status</th>
 <th className="pb-3 pr-4">Criada em</th>
 <th className="pb-3">Ações</th>
 </tr>
 </thead>
 <tbody className="text-slate-300">
 {leagues.map((l) => (
 <tr key={l.id} className="border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors">
 <td className="py-3 pr-4">
 <div className="font-medium text-white">{l.name}</div>
 {l.short_name && <div className="text-xs text-slate-500">{l.short_name}</div>}
 </td>
 <td className="py-3 pr-4 text-slate-400">
 {[l.city, l.state].filter(Boolean).join(', ') || '—'}
 </td>
 <td className="py-3 pr-4 text-slate-400">{l.responsible_name || '—'}</td>
 <td className="py-3 pr-4"><StatusBadge status={l.status} /></td>
 <td className="py-3 pr-4 text-slate-500">{new Date(l.created_at).toLocaleDateString('pt-BR')}</td>
 <td className="py-3">
 <div className="flex gap-2">
 <button onClick={() => { setEditingId(l.id); setForm({ name: l.name, short_name: l.short_name || '', description: l.description || '', city: l.city || '', state: l.state || '', country: l.country || 'Brasil', contact_person: l.contact_person || '', contact_phone: l.contact_phone || '', contact_email: l.contact_email || '', responsible_user_id: l.responsible_user_id ? String(l.responsible_user_id) : '' }); setModalOpen(true); }} className="text-pitch-500 hover:text-pitch-400 text-xs font-medium">Editar</button>
 <button onClick={() => toggleStatus(l)} className={`text-xs font-medium ${l.status === 'active' ? 'text-red-400 hover:text-red-300' : 'text-green-400 hover:text-green-300'}`}>
 {l.status === 'active' ? 'Suspender' : 'Ativar'}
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

 <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Editar Liga' : 'Nova Liga'}>
 <form onSubmit={handleSave} className="space-y-4">
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <FormField label="Nome Oficial *">
 <input required className="input-field" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
 </FormField>
 <FormField label="Nome Abreviado">
 <input className="input-field" maxLength={20} value={form.short_name} onChange={e => setForm({ ...form, short_name: e.target.value })} />
 </FormField>
 </div>
 <FormField label="Descrição">
 <textarea className="input-field min-h-[80px]" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
 </FormField>
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 <FormField label="Cidade"><input className="input-field" value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></FormField>
 <FormField label="Estado"><input className="input-field" value={form.state} onChange={e => setForm({ ...form, state: e.target.value })} /></FormField>
 <FormField label="País"><input className="input-field" value={form.country} onChange={e => setForm({ ...form, country: e.target.value })} /></FormField>
 </div>
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 <FormField label="Contato"><input className="input-field" value={form.contact_person} onChange={e => setForm({ ...form, contact_person: e.target.value })} /></FormField>
 <FormField label="Telefone"><input className="input-field" value={form.contact_phone} onChange={e => setForm({ ...form, contact_phone: e.target.value })} /></FormField>
 <FormField label="Email"><input type="email" className="input-field" value={form.contact_email} onChange={e => setForm({ ...form, contact_email: e.target.value })} /></FormField>
 </div>
 <FormField label="Modalidades" hint="Selecione as modalidades desta liga">
 <div className="flex flex-wrap gap-2 mt-1">
 {sports.map(s => (
 <button key={s.id} type="button" onClick={() => toggleSport(s.id)}
 className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${selectedSports.includes(s.id) ? 'bg-pitch-600/20 border-pitch-500 text-pitch-400' : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600'}`}>
 {s.name}
 </button>
 ))}
 </div>
 </FormField>
 <div className="flex gap-3 pt-4 border-t border-slate-800">
 <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
 <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Salvando...' : 'Salvar'}</button>
 </div>
 </form>
 </Modal>
 </div>
 );
}