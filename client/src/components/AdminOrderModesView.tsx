import { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { AdminEditDialog } from './AdminEditDialog';

interface OrderMode {
  id: number; name: string; requires_table: boolean; requires_customer: boolean;
  requires_covers: boolean; requires_pager: boolean; sort_order: number; is_active: boolean; order_count: number;
}
type ModeForm = Omit<OrderMode, 'id' | 'order_count'>;
const emptyForm: ModeForm = { name: '', requires_table: false, requires_customer: false, requires_covers: false, requires_pager: false, sort_order: 0, is_active: true };

export function AdminOrderModesView({ token, eventId, eventName, onAuthExpired }: { token: string; eventId: number | null; eventName: string; onAuthExpired: () => void }) {
  const [modes, setModes] = useState<OrderMode[]>([]);
  const [form, setForm] = useState<ModeForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<OrderMode | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const load = async () => {
    if (!eventId) { setModes([]); return; }
    try {
      const response = await fetch(`/api/admin/order-modes?eventId=${eventId}`, { headers });
      const data = await response.json();
      if (!response.ok) { if (response.status === 403) onAuthExpired(); throw new Error(data.error || 'Impossibile caricare le modalità.'); }
      setModes(data);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
  };
  useEffect(() => { void load(); }, [headers, eventId]);

  const closeEditor = () => { setEditingId(null); setForm(emptyForm); setError(''); };
  const openNew = () => { setError(''); setForm({ ...emptyForm, sort_order: modes.length + 1 }); setEditingId(0); };
  const openEdit = (mode: OrderMode) => {
    setError(''); setEditingId(mode.id);
    setForm({ name: mode.name, requires_table: mode.requires_table, requires_customer: mode.requires_customer, requires_covers: mode.requires_covers, requires_pager: mode.requires_pager, sort_order: mode.sort_order, is_active: mode.is_active });
  };
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!eventId) return;
    setSaving(true); setError('');
    try {
      const response = await fetch(editingId ? `/api/admin/order-modes/${editingId}?eventId=${eventId}` : `/api/admin/order-modes?eventId=${eventId}`, {
        method: editingId ? 'PUT' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(form)
      });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) { if (response.status === 403) onAuthExpired(); throw new Error(data?.error || 'Salvataggio modalità non riuscito.'); }
      closeEditor(); await load(); setNotice(editingId ? 'Modalità aggiornata.' : 'Modalità creata.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!deleting || !eventId) return;
    setSaving(true); setError('');
    try {
      const response = await fetch(`/api/admin/order-modes/${deleting.id}?eventId=${eventId}`, { method: 'DELETE', headers });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) { if (response.status === 403) onAuthExpired(); throw new Error(data?.error || 'Eliminazione non riuscita.'); }
      setDeleting(null); await load(); setNotice('Modalità eliminata.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };

  const fieldOptions: { key: keyof Pick<ModeForm, 'requires_table' | 'requires_customer' | 'requires_covers' | 'requires_pager'>; label: string }[] = [
    { key: 'requires_table', label: 'Numero tavolo obbligatorio' },
    { key: 'requires_customer', label: 'Nome cliente obbligatorio' },
    { key: 'requires_covers', label: 'Coperti obbligatori (zero ammesso)' },
    { key: 'requires_pager', label: 'Numero cercapersone obbligatorio' },
  ];
  const requirements = (mode: OrderMode) => fieldOptions.filter(({ key }) => mode[key]).map(({ label }) => label.replace(' obbligatorio', '')).join(' · ') || 'Nessun dato aggiuntivo richiesto';

  return <main className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-extrabold text-slate-900">Modalità d’ordine</h2><p className="text-slate-500">Configurazione per l’edizione: {eventName || 'nessuna sagra selezionata'}.</p></div><button type="button" disabled={!eventId} onClick={openNew} className="flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-40"><Plus size={18}/> Nuova modalità</button></header>
    {!eventId && <p className="rounded-xl bg-amber-50 p-4 text-amber-900">Seleziona prima una sagra dalla sezione Sagre.</p>}
    {error && editingId === null && !deleting && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice}</p>}
    <section className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {modes.map((mode) => <article key={mode.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div><h3 className="font-bold text-slate-900">{mode.name} <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${mode.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{mode.is_active ? 'Attiva' : 'Disattivata'}</span></h3><p className="mt-1 text-sm text-slate-600">{requirements(mode)}</p><p className="mt-1 text-xs text-slate-400">Ordini nello storico: {mode.order_count}</p></div>
        <div className="flex gap-2"><button type="button" onClick={() => openEdit(mode)} className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 font-semibold"><Edit3 size={16}/> Modifica</button><button type="button" disabled={mode.order_count > 0} title={mode.order_count ? 'La modalità è presente nello storico: disattivala invece di eliminarla.' : 'Elimina modalità'} onClick={() => { setError(''); setDeleting(mode); }} className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800 disabled:opacity-40"><Trash2 size={16}/> Elimina</button></div>
      </article>)}
      {eventId && modes.length === 0 && <p className="p-5 text-slate-500">Nessuna modalità configurata.</p>}
    </section>
    {editingId !== null && <AdminEditDialog title={`${editingId ? 'Modifica modalità' : 'Nuova modalità'}${editingId ? ` · ${form.name}` : ''}`} saving={saving} onClose={closeEditor} onSubmit={save} saveLabel={editingId ? 'Salva modifiche' : 'Crea modalità'}>
      <label className="block text-sm font-semibold text-slate-700">Nome modalità<input required maxLength={50} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <div className="space-y-2"><p className="text-sm font-bold text-slate-700">Dati richiesti all’operatore</p>{fieldOptions.map(({ key, label }) => <label key={key} className="flex items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm font-medium text-slate-700"><input type="checkbox" checked={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.checked })} className="h-5 w-5"/>{label}</label>)}</div>
      <label className="block text-sm font-semibold text-slate-700">Ordine nel menu<input type="number" min={0} step={1} required value={form.sort_order} onChange={(event) => setForm({ ...form, sort_order: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      {editingId !== 0 && <label className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} className="h-5 w-5"/> Modalità attiva e selezionabile</label>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </AdminEditDialog>}
    {deleting && <div role="dialog" aria-modal="true" aria-labelledby="delete-order-mode-title" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDeleting(null); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h3 id="delete-order-mode-title" className="text-lg font-extrabold">Elimina modalità</h3><p className="mt-2 text-sm text-slate-600">Vuoi eliminare la modalità “{deleting.name}” dall’edizione {eventName}?</p>{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setDeleting(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={saving} onClick={() => void remove()} className="rounded-lg bg-red-700 px-4 py-2.5 font-bold text-white">{saving ? 'Eliminazione…' : 'Elimina'}</button></div></section></div>}
  </main>;
}
