import { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { AdminEditDialog } from './AdminEditDialog';

interface OrderMode {
  id: number; name: string; requires_table: boolean; requires_customer: boolean;
  requires_covers: boolean; requires_pager: boolean; sort_order: number; is_active: boolean; order_count: number;
  receipt_printer_id: number | null; receipt_replaces_department_id: number | null;
}
type ModeForm = Omit<OrderMode, 'id' | 'order_count'>;
interface PrinterOption { id: number; name: string; is_active: boolean; }
interface DepartmentOption { id: number; name: string; printer_id: number; is_active: boolean; }
const emptyForm: ModeForm = { name: '', requires_table: false, requires_customer: false, requires_covers: false, requires_pager: false, sort_order: 0, is_active: true, receipt_printer_id: null, receipt_replaces_department_id: null };

export function AdminOrderModesView({ token, eventId, eventName, onAuthExpired }: { token: string; eventId: number | null; eventName: string; onAuthExpired: () => void }) {
  const [modes, setModes] = useState<OrderMode[]>([]);
  const [printers, setPrinters] = useState<PrinterOption[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [form, setForm] = useState<ModeForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<OrderMode | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const load = async () => {
    if (!eventId) { setModes([]); setPrinters([]); setDepartments([]); return; }
    try {
      const [modesResponse, menuResponse] = await Promise.all([
        fetch(`/api/admin/order-modes?eventId=${eventId}`, { headers }),
        fetch(`/api/admin/menu?eventId=${eventId}`, { headers }),
      ]);
      const [data, menu] = await Promise.all([modesResponse.json(), menuResponse.json()]);
      if (modesResponse.status === 403 || menuResponse.status === 403) onAuthExpired();
      if (!modesResponse.ok) throw new Error(data.error || 'Impossibile caricare le modalità.');
      if (!menuResponse.ok) throw new Error(menu.error || 'Impossibile caricare le stampanti e i reparti.');
      setModes(data); setPrinters(menu.printers || []); setDepartments(menu.departments || []);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
  };
  useEffect(() => { void load(); }, [headers, eventId]);

  const closeEditor = () => { setEditingId(null); setForm(emptyForm); setError(''); };
  const openNew = () => { setError(''); setForm({ ...emptyForm, sort_order: modes.length + 1 }); setEditingId(0); };
  const openEdit = (mode: OrderMode) => {
    setError(''); setEditingId(mode.id);
    setForm({ name: mode.name, requires_table: mode.requires_table, requires_customer: mode.requires_customer, requires_covers: mode.requires_covers, requires_pager: mode.requires_pager, sort_order: mode.sort_order, is_active: mode.is_active, receipt_printer_id: mode.receipt_printer_id, receipt_replaces_department_id: mode.receipt_replaces_department_id });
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
        <div><h3 className="font-bold text-slate-900">{mode.name} <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${mode.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{mode.is_active ? 'Attiva' : 'Disattivata'}</span></h3><p className="mt-1 text-sm text-slate-600">{requirements(mode)}</p><p className="mt-1 text-xs text-slate-500">{mode.receipt_printer_id ? `Riepilogo cliente → ${printers.find((printer) => printer.id === mode.receipt_printer_id)?.name ?? 'stampante configurata'}${mode.receipt_replaces_department_id ? ` · sostituisce la comanda di ${departments.find((department) => department.id === mode.receipt_replaces_department_id)?.name ?? 'reparto'}` : ' · comande reparto mantenute'}` : 'Solo comande interne'}</p><p className="mt-1 text-xs text-slate-400">Ordini nello storico: {mode.order_count}</p></div>
        <div className="flex gap-2"><button type="button" onClick={() => openEdit(mode)} className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 font-semibold"><Edit3 size={16}/> Modifica</button><button type="button" disabled={mode.order_count > 0} title={mode.order_count ? 'La modalità è presente nello storico: disattivala invece di eliminarla.' : 'Elimina modalità'} onClick={() => { setError(''); setDeleting(mode); }} className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800 disabled:opacity-40"><Trash2 size={16}/> Elimina</button></div>
      </article>)}
      {eventId && modes.length === 0 && <p className="p-5 text-slate-500">Nessuna modalità configurata.</p>}
    </section>
    {editingId !== null && <AdminEditDialog title={`${editingId ? 'Modifica modalità' : 'Nuova modalità'}${editingId ? ` · ${form.name}` : ''}`} saving={saving} onClose={closeEditor} onSubmit={save} saveLabel={editingId ? 'Salva modifiche' : 'Crea modalità'}>
      <label className="block text-sm font-semibold text-slate-700">Nome modalità<input required maxLength={50} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <div className="space-y-2"><p className="text-sm font-bold text-slate-700">Dati richiesti all’operatore</p>{fieldOptions.map(({ key, label }) => <label key={key} className="flex items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm font-medium text-slate-700"><input type="checkbox" checked={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.checked })} className="h-5 w-5"/>{label}</label>)}</div>
      <section className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
        <div><h3 className="font-bold text-slate-900">Riepilogo completo per il cliente</h3><p className="mt-1 text-sm text-slate-600">Il riepilogo include tutte le voci, quantità, prezzi, sconti e totale. Le comande degli altri reparti restano invariate.</p></div>
        <label className="block text-sm font-semibold text-slate-700">Stampante del riepilogo
          <select value={form.receipt_printer_id ?? ''} onChange={(event) => {
            const printerId = event.target.value ? Number(event.target.value) : null;
            const retainsDepartment = departments.some((department) => department.id === form.receipt_replaces_department_id && department.printer_id === printerId && department.is_active);
            setForm({ ...form, receipt_printer_id: printerId, receipt_replaces_department_id: retainsDepartment ? form.receipt_replaces_department_id : null });
          }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">
            <option value="">Nessun riepilogo · solo comande</option>{printers.filter((printer) => printer.is_active).map((printer) => <option key={printer.id} value={printer.id}>{printer.name}</option>)}
          </select>
        </label>
        {form.receipt_printer_id && <label className="block text-sm font-semibold text-slate-700">Comanda del reparto associato
          <select value={form.receipt_replaces_department_id ?? ''} onChange={(event) => setForm({ ...form, receipt_replaces_department_id: event.target.value ? Number(event.target.value) : null })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">
            <option value="">Mantieni la comanda · stampa due ticket separati</option>{departments.filter((department) => department.is_active && department.printer_id === form.receipt_printer_id).map((department) => <option key={department.id} value={department.id}>Sostituisci la comanda di {department.name}</option>)}
          </select>
        </label>}
        {form.receipt_printer_id && <p className="text-xs text-slate-600">Se scegli un reparto, il riepilogo sostituisce la sua comanda interna. Se la stampante è di reparto e lasci il campo vuoto, vengono stampati entrambi i ticket; su una stampante dedicata viene stampato solo il riepilogo.</p>}
      </section>
      <label className="block text-sm font-semibold text-slate-700">Ordine nel menu<input type="number" min={0} step={1} required value={form.sort_order} onChange={(event) => setForm({ ...form, sort_order: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      {editingId !== 0 && <label className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} className="h-5 w-5"/> Modalità attiva e selezionabile</label>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </AdminEditDialog>}
    {deleting && <div role="dialog" aria-modal="true" aria-labelledby="delete-order-mode-title" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDeleting(null); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h3 id="delete-order-mode-title" className="text-lg font-extrabold">Elimina modalità</h3><p className="mt-2 text-sm text-slate-600">Vuoi eliminare la modalità “{deleting.name}” dall’edizione {eventName}?</p>{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setDeleting(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={saving} onClick={() => void remove()} className="rounded-lg bg-red-700 px-4 py-2.5 font-bold text-white">{saving ? 'Eliminazione…' : 'Elimina'}</button></div></section></div>}
  </main>;
}
