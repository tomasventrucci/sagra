import { useEffect, useMemo, useState } from 'react';
import { CopyPlus, Edit3, RadioTower } from 'lucide-react';
import { AdminEditDialog } from './AdminEditDialog';

interface EventRecord { id: number; name: string; is_active: boolean; opened_at: string; closed_at: string | null; product_count: number; }
export function AdminEventsView({ token, activeEventId, selectedEventId, onSelectEvent, onCreated, onActivated, onRenamed, onDeleted, onAuthExpired }: { token: string; activeEventId: number | null; selectedEventId: number | null; onSelectEvent: (event: EventRecord) => void; onCreated: (event: EventRecord) => void; onActivated: (event: EventRecord) => void; onRenamed: (event: Pick<EventRecord, 'id' | 'name' | 'is_active'>) => void; onDeleted: (deletedId: number, event: EventRecord | null) => void; onAuthExpired: () => void }) {
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [name, setName] = useState('');
  const [copyConfiguration, setCopyConfiguration] = useState(false);
  const [copyFromEventId, setCopyFromEventId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<EventRecord | null>(null);
  const [editTarget, setEditTarget] = useState<EventRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = async () => {
    setLoading(true);
    try { const r = await fetch('/api/admin/events', { headers }); const data = await r.json(); if (!r.ok) { if (r.status === 403) onAuthExpired(); throw new Error(data.error || 'Impossibile caricare le sagre.'); } setEvents(data); setCopyFromEventId((current) => current || String(data.find((item: EventRecord) => item.is_active)?.id ?? data[0]?.id ?? '')); }
    catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [headers, activeEventId]);
  const create = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try { const r = await fetch('/api/admin/events', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), copyConfiguration, ...(copyConfiguration ? { copyFromEventId: Number(copyFromEventId) } : {}) }) }); const data = await r.json(); if (!r.ok) { if (r.status === 403) onAuthExpired(); throw new Error(data.error || 'Creazione sagra non riuscita.'); } setName(''); onCreated(data); await load(); setNotice(copyConfiguration ? `Creata ${data.name} copiando ${data.copied.products} articoli, ${data.copied.categories} categorie, ${data.copied.departments} reparti e ${data.copied.printers} stampanti. È selezionata per la gestione e non è ancora attiva.` : `Creata ${data.name} senza configurazione copiata. È selezionata per la gestione e non è ancora attiva.`); }
    catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  const activate = async (item: EventRecord) => {
    setSaving(true); setError(''); setNotice('');
    try { const r = await fetch(`/api/admin/events/${item.id}/activate`, { method: 'PUT', headers }); const data = await r.json(); if (!r.ok) { if (r.status === 403) onAuthExpired(); throw new Error(data.error || 'Attivazione non riuscita.'); } onActivated(data); await load(); setNotice(`${data.name} è attiva. Gli operatori vedranno questo menu e i nuovi ordini saranno registrati su questa sagra.`); }
    catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  const remove = async (item: EventRecord) => {
    if (item.id === activeEventId) { setError('La sagra attiva non può essere eliminata.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/events/${item.id}`, { method: 'DELETE', headers }); const data = await response.json();
      if (!response.ok) { if (response.status === 403) onAuthExpired(); throw new Error(data.error || 'Eliminazione non riuscita.'); }
      const fallback = events.find((event) => event.id !== item.id && event.is_active) ?? null;
      setCopyFromEventId((current) => Number(current) === item.id ? String(fallback?.id ?? '') : current);
      setDeleteTarget(null); onDeleted(item.id, fallback); await load(); setNotice(`La sagra "${item.name}" e i dati associati sono stati eliminati.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  const saveName = async (event: React.FormEvent) => {
    event.preventDefault(); if (!editTarget) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/events/${editTarget.id}`, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: editName.trim() }) });
      const data = await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data.error || 'Modifica nome non riuscita.');
      setEvents((current) => current.map((item) => item.id === data.id ? { ...item, name: data.name } : item));
      onRenamed(data); setEditTarget(null); setNotice(`Nome aggiornato in “${data.name}”.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  return <main className="p-4 max-w-5xl mx-auto w-full space-y-5">
    <header><h2 className="text-2xl font-extrabold text-slate-900">Sagre ed edizioni</h2><p className="text-slate-500">Ogni edizione mantiene il proprio menu, le proprie stampanti, le giacenze e le statistiche.</p><p className="mt-2 text-sm text-slate-600"><strong>Configura</strong> seleziona l’edizione da amministrare in Articoli, Stampanti e Statistiche; <strong>Attiva</strong> stabilisce invece quale menu vedono gli operatori e su quale sagra vengono registrati i nuovi ordini.</p></header>
    <form onSubmit={create} className="rounded-2xl border border-slate-200 bg-white p-4 md:p-6 space-y-4">
      <h3 className="font-bold text-lg flex items-center gap-2"><CopyPlus size={20}/> Crea una nuova edizione</h3>
      <p className="text-sm text-slate-600">Puoi partire da una sagra vuota oppure copiare un’edizione esistente. Quando copi, le giacenze vengono azzerate e prezzi e configurazione del menu restano invariati.</p>
      <label className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={copyConfiguration} onChange={(e) => setCopyConfiguration(e.target.checked)} className="h-5 w-5"/> Copia configurazione da un’altra sagra</label>
      <div className="grid md:grid-cols-2 gap-3"><label className="text-sm font-semibold">Nome nuova sagra<input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="es. SagraA 2027" className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/></label>{copyConfiguration && <label className="text-sm font-semibold">Edizione da cui copiare<select required value={copyFromEventId} onChange={(e) => setCopyFromEventId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5">{events.map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_active ? ' · attiva' : ''}</option>)}</select></label>}</div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}{notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice}</p>}
      <button disabled={saving || (copyConfiguration && !events.length)} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? 'Salvataggio…' : copyConfiguration ? 'Crea edizione copiando la configurazione' : 'Crea sagra vuota'}</button>
    </form>
    <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden"><div className="p-4 border-b border-slate-100"><h3 className="font-bold text-lg">Edizioni disponibili</h3></div>{loading ? <p className="p-5 text-slate-500">Caricamento…</p> : events.length ? <div className="divide-y divide-slate-100">{events.map((item) => <article key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between"><div><p className="font-bold text-slate-900">{item.name}{item.id === activeEventId && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-xs text-emerald-800"><RadioTower size={13}/> Attiva</span>}{item.id === selectedEventId && <span className="ml-2 rounded-full bg-blue-100 px-2 py-1 text-xs text-blue-800">In gestione</span>}</p><p className="text-sm text-slate-500">{item.product_count} articoli{item.is_active ? ' · Gli operatori usano questo menu' : ` · Creata il ${new Date(item.opened_at).toLocaleDateString('it-IT')}`}</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={item.id === selectedEventId || saving} onClick={() => { onSelectEvent(item); setNotice(`Ora stai configurando ${item.name}. La sagra attiva per gli operatori non cambia.`); }} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 disabled:bg-slate-100">Configura</button><button type="button" disabled={saving} onClick={() => { setEditName(item.name); setEditTarget(item); setError(''); }} className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 font-semibold"><Edit3 size={16}/> Modifica</button>{item.id !== activeEventId && <><button type="button" disabled={saving} onClick={() => void activate(item)} className="rounded-lg border border-blue-300 px-4 py-2 font-semibold text-blue-800 disabled:opacity-50">Attiva</button><button type="button" disabled={saving} onClick={() => { setError(''); setDeleteTarget(item); }} className="rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">Elimina</button></>}</div></article>)}</div> : <p className="p-5 text-slate-500">Nessuna sagra creata.</p>}</section>
    {editTarget && <AdminEditDialog title={`Modifica sagra · ${editTarget.name}`} saving={saving} onClose={() => setEditTarget(null)} onSubmit={saveName} saveLabel="Salva nome" maxWidthClass="max-w-md">
      <label className="block text-sm font-semibold">Nome sagra<input autoFocus required maxLength={100} value={editName} onChange={(e) => setEditName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base"/></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </AdminEditDialog>}
    {deleteTarget && <div role="dialog" aria-modal="true" aria-labelledby="delete-event-title" onClick={(event) => { if (event.target === event.currentTarget && !saving) setDeleteTarget(null); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <h3 id="delete-event-title" className="text-xl font-extrabold text-slate-900">Eliminare “{deleteTarget.name}”?</h3>
        <p className="mt-3 text-sm leading-6 text-slate-600">Verranno eliminati anche il menu, la configurazione, gli ordini e le statistiche associati. Questa operazione è irreversibile.</p>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-3"><button type="button" disabled={saving} onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 disabled:opacity-50">Annulla</button><button type="button" disabled={saving} onClick={() => void remove(deleteTarget)} className="rounded-lg bg-red-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">{saving ? 'Eliminazione…' : 'Elimina sagra'}</button></div>
      </section>
    </div>}
  </main>;
}
