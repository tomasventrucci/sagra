import { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Printer, Trash2 } from 'lucide-react';
import { AdminEditDialog } from './AdminEditDialog';

interface PrinterRecord { id: number; name: string; manufacturer: string; model: string; printer_ip: string; printer_port: number; codepage_byte: number; enable_buzzer: boolean; is_active: boolean; profile_id: number; profile_name: string; }
type TicketSize = 'normal' | 'doubleHeight' | 'double';
interface PrintProfile { id: number; name: string; header_text: string; footer_text: string; header_size: TicketSize; order_info_size: TicketSize; items_size: TicketSize; footer_size: TicketSize; receipt_header_text: string; receipt_footer_text: string; receipt_header_size: TicketSize; receipt_order_info_size: TicketSize; receipt_items_size: TicketSize; receipt_footer_size: TicketSize; printer_count: number; }
type PrinterForm = Omit<PrinterRecord, 'id' | 'profile_name'> & { id?: number };
type ProfileForm = Pick<PrintProfile, 'name' | 'header_text' | 'footer_text' | 'header_size' | 'order_info_size' | 'items_size' | 'footer_size' | 'receipt_header_text' | 'receipt_footer_text' | 'receipt_header_size' | 'receipt_order_info_size' | 'receipt_items_size' | 'receipt_footer_size'> & { id?: number };
const emptyPrinter: PrinterForm = { name: '', manufacturer: 'SEWOO', model: 'SLK-TS100', printer_ip: '', printer_port: 9100, codepage_byte: 19, enable_buzzer: true, is_active: true, profile_id: 0 };
const printerModels = [{ manufacturer: 'SEWOO', model: 'SLK-TS100', label: 'Sewoo SLK-TS100' }, { manufacturer: 'SEWOO', model: 'LK-T32EB', label: 'Sewoo LK-T32EB' }, { manufacturer: 'GENERIC', model: 'ESC_POS', label: 'Generica ESC/POS' }];
const emptyProfile: ProfileForm = { name: '', header_text: '', footer_text: '', header_size: 'normal', order_info_size: 'double', items_size: 'doubleHeight', footer_size: 'normal', receipt_header_text: '', receipt_footer_text: '', receipt_header_size: 'normal', receipt_order_info_size: 'double', receipt_items_size: 'normal', receipt_footer_size: 'normal' };
const ticketSizes: Array<{ value: TicketSize; label: string }> = [
  { value: 'normal', label: 'Normale' },
  { value: 'doubleHeight', label: 'Alta (doppia altezza)' },
  { value: 'double', label: 'Grande (doppia altezza e larghezza)' },
];
const ticketSizeLabel = (value: TicketSize) => ticketSizes.find((size) => size.value === value)?.label ?? value;
const exportPrinters = (printers: PrinterRecord[]) => {
  const quote = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows: unknown[][] = [['id_stampante', 'nome', 'marca', 'modello', 'ip', 'porta', 'codepage_byte', 'cicalino', 'profilo', 'attiva'], ...printers.map((p) => [p.id, p.name, p.manufacturer, p.model, p.printer_ip, p.printer_port, p.codepage_byte, p.enable_buzzer, p.profile_name, p.is_active])];
  const blob = new Blob(['\ufeff' + rows.map((r) => r.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'stampanti.csv'; a.click(); URL.revokeObjectURL(url);
};

export function AdminPrintersView({ token, eventId, eventName, onAuthExpired }: { token: string; eventId: number | null; eventName: string; onAuthExpired: () => void }) {
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const eventQuery = eventId ? `?eventId=${eventId}` : '';
  const [tab, setTab] = useState<'PRINTERS' | 'PROFILES'>('PRINTERS');
  const [printers, setPrinters] = useState<PrinterRecord[]>([]);
  const [profiles, setProfiles] = useState<PrintProfile[]>([]);
  const [printerForm, setPrinterForm] = useState<PrinterForm>(emptyPrinter);
  const [editingPrinter, setEditingPrinter] = useState<PrinterRecord | null>(null);
  const [editPrinterForm, setEditPrinterForm] = useState<PrinterForm>(emptyPrinter);
  const [profileForm, setProfileForm] = useState<ProfileForm>(emptyProfile);
  const [editingProfile, setEditingProfile] = useState<PrintProfile | null>(null);
  const [editProfileForm, setEditProfileForm] = useState<ProfileForm>(emptyProfile);
  const [deletePrinterTarget, setDeletePrinterTarget] = useState<PrinterRecord | null>(null);
  const [deleteProfileTarget, setDeleteProfileTarget] = useState<PrintProfile | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);

  const loadPrinters = async () => {
    if (!eventId) { setPrinters([]); return; }
    const response = await fetch(`/api/admin/printers${eventQuery}`, { headers }); const data = await response.json();
    if (response.status === 403) onAuthExpired();
    if (!response.ok) throw new Error(data.error || 'Impossibile caricare le stampanti.');
    setPrinters(data);
  };
  const loadProfiles = async () => {
    if (!eventId) { setProfiles([]); return; }
    const response = await fetch(`/api/admin/print-profiles${eventQuery}`, { headers }); const data = await response.json();
    if (response.status === 403) onAuthExpired();
    if (!response.ok) throw new Error(data.error || 'Impossibile caricare i profili.');
    setProfiles(data);
  };
  const loadAll = async () => { await Promise.all([loadPrinters(), loadProfiles()]); };
  useEffect(() => { void loadAll().catch((e) => setError(e.message)); }, [headers, eventId]);

  const savePrinter = async (event: React.FormEvent, form: PrinterForm, isEdit: boolean) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const { id, ...body } = form;
      const response = await fetch(`${isEdit ? `/api/admin/printers/${id}` : '/api/admin/printers'}${eventQuery}`, { method: isEdit ? 'PUT' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Salvataggio stampante non riuscito.');
      if (isEdit) setEditingPrinter(null); else setPrinterForm({ ...emptyPrinter, profile_id: profiles[0]?.id ?? 0 });
      await loadAll(); setNotice(isEdit ? 'Stampante aggiornata.' : 'Stampante configurata.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  const openEditPrinter = (printer: PrinterRecord) => {
    setEditingPrinter(printer);
    setEditPrinterForm({ id: printer.id, name: printer.name, manufacturer: printer.manufacturer, model: printer.model, printer_ip: printer.printer_ip, printer_port: printer.printer_port, codepage_byte: printer.codepage_byte, enable_buzzer: printer.enable_buzzer, is_active: printer.is_active, profile_id: printer.profile_id });
    setError('');
  };
  const saveProfile = async (event: React.FormEvent, form: ProfileForm, isEdit: boolean) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const { id, ...body } = form;
      const response = await fetch(`${isEdit ? `/api/admin/print-profiles/${id}` : '/api/admin/print-profiles'}${eventQuery}`, { method: isEdit ? 'PUT' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Salvataggio profilo non riuscito.');
      if (isEdit) setEditingProfile(null); else setProfileForm(emptyProfile);
      await loadProfiles(); setNotice(isEdit ? 'Profilo aggiornato.' : 'Profilo creato.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  const openEditProfile = (profile: PrintProfile) => {
    setEditingProfile(profile);
    setEditProfileForm({ id: profile.id, name: profile.name, header_text: profile.header_text, footer_text: profile.footer_text, header_size: profile.header_size, order_info_size: profile.order_info_size, items_size: profile.items_size, footer_size: profile.footer_size, receipt_header_text: profile.receipt_header_text, receipt_footer_text: profile.receipt_footer_text, receipt_header_size: profile.receipt_header_size, receipt_order_info_size: profile.receipt_order_info_size, receipt_items_size: profile.receipt_items_size, receipt_footer_size: profile.receipt_footer_size });
    setError('');
  };
  const removePrinter = async () => {
    if (!deletePrinterTarget) return;
    setSaving(true); setError('');
    try {
      const response = await fetch(`/api/admin/printers/${deletePrinterTarget.id}${eventQuery}`, { method: 'DELETE', headers });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Eliminazione stampante non riuscita.');
      setDeletePrinterTarget(null); await loadAll(); setNotice('Stampante eliminata.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  const removeProfile = async () => {
    if (!deleteProfileTarget) return;
    setSaving(true); setError('');
    try {
      const response = await fetch(`/api/admin/print-profiles/${deleteProfileTarget.id}${eventQuery}`, { method: 'DELETE', headers });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Eliminazione profilo non riuscita.');
      setDeleteProfileTarget(null); await loadProfiles(); setNotice('Profilo eliminato.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  const testPrinter = async (printer: PrinterRecord) => {
    setTestingId(printer.id); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/printers/${printer.id}/test${eventQuery}`, { method: 'POST', headers }); const data = await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data.error || 'Stampa di prova non riuscita.');
      setNotice(data.message || `Stampa di prova inviata a ${printer.name}.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setTestingId(null); }
  };

  const printerFields = (form: PrinterForm, setForm: (next: PrinterForm) => void, editing = false) => <>
    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      <label className="text-sm font-semibold">Nome<input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
      <label className="text-sm font-semibold">Marca e modello<select required value={`${form.manufacturer}/${form.model}`} onChange={(e) => { const selected = printerModels.find((item) => `${item.manufacturer}/${item.model}` === e.target.value); if (selected) setForm({ ...form, manufacturer: selected.manufacturer, model: selected.model }); }} className="mt-1 w-full rounded-lg border bg-white p-2.5">{printerModels.map((item) => <option key={`${item.manufacturer}/${item.model}`} value={`${item.manufacturer}/${item.model}`}>{item.label}</option>)}</select></label>
      <label className="text-sm font-semibold">Indirizzo IP<input required placeholder="192.168.1.201" value={form.printer_ip} onChange={(e) => setForm({ ...form, printer_ip: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
      <label className="text-sm font-semibold">Profilo di stampa<select required value={form.profile_id || ''} onChange={(e) => setForm({ ...form, profile_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border bg-white p-2.5"><option value="" disabled>Seleziona un profilo</option>{profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select></label>
      <label className="text-sm font-semibold">Porta<input required type="number" min="1" max="65535" value={form.printer_port} onChange={(e) => setForm({ ...form, printer_port: Number(e.target.value) })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
      <label className="text-sm font-semibold">Code page<input required type="number" min="0" max="255" value={form.codepage_byte} onChange={(e) => setForm({ ...form, codepage_byte: Number(e.target.value) })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
    </div>
    <div className="flex flex-wrap gap-5 text-sm font-medium"><label className="flex items-center gap-2"><input type="checkbox" checked={form.enable_buzzer} onChange={(e) => setForm({ ...form, enable_buzzer: e.target.checked })}/> Attiva cicalino</label>{editing && <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })}/> Stampante attiva</label>}</div>
  </>;
  const profileFields = (form: ProfileForm, setForm: (next: ProfileForm) => void) => <>
    <label className="block text-sm font-semibold">Nome profilo<input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="es. Interno, Esterno, Cucina" className="mt-1 w-full rounded-lg border p-2.5 font-normal" /></label>
    <section className="space-y-3 rounded-xl border border-slate-200 p-4">
    <div><h4 className="font-bold text-slate-900">Comanda interna</h4><p className="text-sm text-slate-500">Layout della copia operativa destinata al reparto.</p></div>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="text-sm font-semibold">Dimensione header<select value={form.header_size} onChange={(e) => setForm({ ...form, header_size: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
      <label className="text-sm font-semibold">Dimensione riepilogo ordine<select value={form.order_info_size} onChange={(e) => setForm({ ...form, order_info_size: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
      <label className="text-sm font-semibold">Dimensione lista articoli<select value={form.items_size} onChange={(e) => setForm({ ...form, items_size: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
      <label className="text-sm font-semibold">Dimensione footer<select value={form.footer_size} onChange={(e) => setForm({ ...form, footer_size: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
    </div>
    <label className="block text-sm font-semibold">Header / intestazione<textarea maxLength={1000} rows={3} value={form.header_text} onChange={(e) => setForm({ ...form, header_text: e.target.value })} placeholder="Testo iniziale facoltativo" className="mt-1 w-full rounded-lg border p-3 font-normal" /></label>
    <label className="block text-sm font-semibold">Footer / piè di pagina<textarea maxLength={1000} rows={3} value={form.footer_text} onChange={(e) => setForm({ ...form, footer_text: e.target.value })} placeholder="Testo finale facoltativo" className="mt-1 w-full rounded-lg border p-3 font-normal" /></label>
    </section>
    <section className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
    <div><h4 className="font-bold text-slate-900">Riepilogo cliente</h4><p className="text-sm text-slate-500">Layout distinto, con tutte le voci e i prezzi dell’ordine.</p></div>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="text-sm font-semibold">Dimensione header<select value={form.receipt_header_size} onChange={(e) => setForm({ ...form, receipt_header_size: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
      <label className="text-sm font-semibold">Dimensione dati ordine<select value={form.receipt_order_info_size} onChange={(e) => setForm({ ...form, receipt_order_info_size: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
      <label className="text-sm font-semibold">Dimensione lista articoli<select value={form.receipt_items_size} onChange={(e) => setForm({ ...form, receipt_items_size: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
      <label className="text-sm font-semibold">Dimensione footer<select value={form.receipt_footer_size} onChange={(e) => setForm({ ...form, receipt_footer_size: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
    </div>
    <label className="block text-sm font-semibold">Header / intestazione<textarea maxLength={1000} rows={3} value={form.receipt_header_text} onChange={(e) => setForm({ ...form, receipt_header_text: e.target.value })} placeholder="Es. nome sagra, indirizzo o messaggio per il cliente" className="mt-1 w-full rounded-lg border p-3 font-normal" /></label>
    <label className="block text-sm font-semibold">Footer / piè di pagina<textarea maxLength={1000} rows={3} value={form.receipt_footer_text} onChange={(e) => setForm({ ...form, receipt_footer_text: e.target.value })} placeholder="Es. messaggio di ringraziamento" className="mt-1 w-full rounded-lg border p-3 font-normal" /></label>
    </section>
  </>;
  return <main className="mx-auto w-full max-w-5xl space-y-5 p-4">
    <header><h2 className="text-2xl font-extrabold text-slate-900">Stampanti e profili · {eventName || 'nessuna sagra selezionata'}</h2><p className="text-slate-500">Gestisci i dispositivi LAN e i formati di stampa di questa edizione.</p></header>
    {error && !editingPrinter && !editingProfile && !deletePrinterTarget && !deleteProfileTarget && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}{notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{notice}</p>}
    {!eventId ? <p className="rounded-xl bg-amber-50 p-4 text-amber-900">Seleziona un’edizione dalla sezione Sagre.</p> : <>
      <nav className="flex gap-2 border-b border-slate-200" role="tablist" aria-label="Gestione stampanti">
        {([['PRINTERS', 'Stampanti'], ['PROFILES', 'Profili stampa']] as const).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setError(''); setNotice(''); }} className={`border-b-2 px-4 py-3 font-bold ${tab === key ? 'border-blue-700 text-blue-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{label}</button>)}
      </nav>
      {tab === 'PRINTERS' ? <div className="space-y-5">
        <form onSubmit={(e) => void savePrinter(e, printerForm, false)} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
          <h3 className="text-lg font-bold">Nuova stampante</h3>
          {printerFields(printerForm, setPrinterForm)}
          {profiles.length === 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Crea prima un profilo nella scheda “Profili stampa”.</p>}
          <button disabled={saving || profiles.length === 0} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? 'Salvataggio…' : 'Crea stampante'}</button>
        </form>
        <section className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white"><div className="flex items-center justify-between p-4"><h3 className="font-bold">Stampanti configurate ({printers.length})</h3><button type="button" onClick={() => exportPrinters(printers)} className="rounded-lg border px-3 py-2 text-sm font-semibold">Esporta CSV</button></div>{printers.length ? printers.map((p) => <article key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="flex items-center gap-3"><Printer className="text-slate-400"/><div><p className="font-bold">{p.name}{!p.is_active && <span className="ml-2 text-xs text-amber-700">Inattiva</span>}</p><p className="text-sm text-slate-500">{p.manufacturer} {p.model} · {p.printer_ip}:{p.printer_port} · {p.profile_name} · Code page {p.codepage_byte} · {p.enable_buzzer ? 'Cicalino attivo' : 'Senza cicalino'}</p></div></div><div className="flex gap-2"><button type="button" disabled={testingId !== null} onClick={() => void testPrinter(p)} className="flex items-center gap-2 rounded-lg border px-3 py-2 font-semibold disabled:opacity-50"><Printer size={16}/>{testingId === p.id ? 'Invio…' : 'Stampa prova'}</button><button type="button" onClick={() => openEditPrinter(p)} className="flex items-center gap-2 rounded-lg border px-3 py-2 font-semibold"><Edit3 size={16}/> Modifica</button><button type="button" aria-label={`Elimina ${p.name}`} onClick={() => { setError(''); setDeletePrinterTarget(p); }} className="flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700"><Trash2 size={16}/> Elimina</button></div></article>) : <p className="p-5 text-slate-500">Nessuna stampante configurata.</p>}</section>
      </div> : <div className="space-y-5">
        <form onSubmit={(e) => void saveProfile(e, profileForm, false)} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
          <h3 className="text-lg font-bold">Nuovo profilo di stampa</h3>
          {profileFields(profileForm, setProfileForm)}
          <button disabled={saving} className="flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50"><Plus size={18}/>{saving ? 'Salvataggio…' : 'Crea profilo'}</button>
        </form>
        <section className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white"><h3 className="p-4 font-bold">Profili configurati ({profiles.length})</h3>{profiles.length ? profiles.map((profile) => <article key={profile.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-bold">{profile.name}</p><p className="text-sm text-slate-500">{profile.printer_count} stampanti associate · Comanda interna: header {profile.header_text ? ticketSizeLabel(profile.header_size) : 'non attivo'}, footer {profile.footer_text ? ticketSizeLabel(profile.footer_size) : 'non attivo'} · Riepilogo cliente: header {profile.receipt_header_text ? ticketSizeLabel(profile.receipt_header_size) : 'non attivo'}, footer {profile.receipt_footer_text ? ticketSizeLabel(profile.receipt_footer_size) : 'non attivo'}</p></div><div className="flex gap-2"><button type="button" onClick={() => openEditProfile(profile)} className="flex items-center gap-2 rounded-lg border px-3 py-2 font-semibold"><Edit3 size={16}/> Modifica</button><button type="button" disabled={profile.printer_count > 0} title={profile.printer_count > 0 ? 'Riassegna prima le stampanti associate.' : undefined} onClick={() => { setError(''); setDeleteProfileTarget(profile); }} className="flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={16}/> Elimina</button></div></article>) : <p className="p-5 text-slate-500">Nessun profilo configurato.</p>}</section>
      </div>}
    </>}
    {editingPrinter && <AdminEditDialog title={`Modifica stampante · ${editingPrinter.name}`} saving={saving} onClose={() => setEditingPrinter(null)} onSubmit={(e) => void savePrinter(e, editPrinterForm, true)}>
      {printerFields(editPrinterForm, setEditPrinterForm, true)}{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
    </AdminEditDialog>}
    {editingProfile && <AdminEditDialog title={`Modifica profilo · ${editingProfile.name}`} saving={saving} onClose={() => setEditingProfile(null)} onSubmit={(e) => void saveProfile(e, editProfileForm, true)}>
      {profileFields(editProfileForm, setEditProfileForm)}{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
    </AdminEditDialog>}
    {deletePrinterTarget && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h3 className="text-xl font-extrabold">Eliminare “{deletePrinterTarget.name}”?</h3><p className="mt-3 text-sm text-slate-600">La stampante non può essere eliminata se è assegnata a un reparto.</p>{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setDeletePrinterTarget(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={saving} onClick={() => void removePrinter()} className="rounded-lg bg-red-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">{saving ? 'Eliminazione…' : 'Elimina stampante'}</button></div></section></div>}
    {deleteProfileTarget && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h3 className="text-xl font-extrabold">Eliminare il profilo “{deleteProfileTarget.name}”?</h3><p className="mt-3 text-sm text-slate-600">I profili assegnati a una stampante non possono essere eliminati. Riassegna prima le stampanti.</p>{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setDeleteProfileTarget(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={saving || deleteProfileTarget.printer_count > 0} onClick={() => void removeProfile()} className="rounded-lg bg-red-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">{saving ? 'Eliminazione…' : 'Elimina profilo'}</button></div></section></div>}
  </main>;
}
