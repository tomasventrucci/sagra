import { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Printer, Trash2 } from 'lucide-react';
import { AdminEditDialog } from './AdminEditDialog';

interface PrinterRecord { id: number; name: string; manufacturer: string; model: string; printer_ip: string; printer_port: number; codepage_byte: number; enable_buzzer: boolean; is_active: boolean; profile_id: number; profile_name: string; }
type FieldKey = 'service' | 'table' | 'customer' | 'covers' | 'pager' | 'operator' | 'orderNumber' | 'time';
type VisibleFields = { internal: Record<FieldKey, boolean>; receipt: Record<FieldKey, boolean> };
const defaultVisibleFields = (): VisibleFields => { const fields = { service:true, table:true, customer:true, covers:true, pager:true, operator:true, orderNumber:true, time:true }; return { internal: { ...fields }, receipt: { ...fields } }; };
type FontSection = 'header' | 'orderInfo' | 'items' | 'footer';
type UppercaseSections = { internal: Record<FontSection, boolean>; receipt: Record<FontSection, boolean> };
const defaultUppercaseSections = (): UppercaseSections => ({ internal: { header: false, orderInfo: false, items: false, footer: false }, receipt: { header: false, orderInfo: false, items: false, footer: false } });
type TicketFonts = { internal: Record<FontSection, 'A' | 'B'>; receipt: Record<FontSection, 'A' | 'B'> };
const defaultFonts = (): TicketFonts => ({ internal: { header: 'A', orderInfo: 'A', items: 'A', footer: 'A' }, receipt: { header: 'A', orderInfo: 'A', items: 'A', footer: 'A' } });
type TicketSize = 'normal' | 'doubleHeight' | 'double';
interface PrintProfile { id: number; name: string; header_text: string; footer_text: string; header_size: TicketSize; order_info_size: TicketSize; items_size: TicketSize; footer_size: TicketSize; receipt_header_text: string; receipt_footer_text: string; receipt_header_size: TicketSize; receipt_order_info_size: TicketSize; receipt_items_size: TicketSize; receipt_footer_size: TicketSize; receipt_price_alignment: 'left' | 'right'; fonts: TicketFonts; visible_fields: VisibleFields; uppercase_sections: UppercaseSections; printer_count: number; }
type PrinterForm = Omit<PrinterRecord, 'id' | 'profile_name'> & { id?: number };
type ProfileForm = Pick<PrintProfile, 'name' | 'header_text' | 'footer_text' | 'header_size' | 'order_info_size' | 'items_size' | 'footer_size' | 'receipt_header_text' | 'receipt_footer_text' | 'receipt_header_size' | 'receipt_order_info_size' | 'receipt_items_size' | 'receipt_footer_size' | 'receipt_price_alignment' | 'fonts' | 'visible_fields' | 'uppercase_sections'> & { id?: number };
const emptyPrinter: PrinterForm = { name: '', manufacturer: 'SEWOO', model: 'SLK-TS100', printer_ip: '', printer_port: 9100, codepage_byte: 19, enable_buzzer: true, is_active: true, profile_id: 0 };
const printerModels = [{ manufacturer: 'SEWOO', model: 'SLK-TS100', label: 'Sewoo SLK-TS100' }, { manufacturer: 'SEWOO', model: 'LK-T32EB', label: 'Sewoo LK-T32EB' }, { manufacturer: 'GENERIC', model: 'ESC_POS', label: 'Generica ESC/POS' }];
const emptyProfile: ProfileForm = { name: '', header_text: '', footer_text: '', header_size: 'normal', order_info_size: 'double', items_size: 'doubleHeight', footer_size: 'normal', receipt_header_text: '', receipt_footer_text: '', receipt_header_size: 'normal', receipt_order_info_size: 'double', receipt_items_size: 'normal', receipt_footer_size: 'normal', receipt_price_alignment: 'right', fonts: defaultFonts(), visible_fields: defaultVisibleFields(), uppercase_sections: defaultUppercaseSections() };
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

type ProfileLayout = 'internal' | 'receipt';
const profileSections: Array<{ key: FontSection; label: string }> = [
  { key: 'header', label: 'Header' }, { key: 'orderInfo', label: 'Dati ordine' },
  { key: 'items', label: 'Lista articoli' }, { key: 'footer', label: 'Footer' },
];
const printableFields: Array<[FieldKey, string]> = [
  ['service', 'Servizio'], ['table', 'Tavolo'], ['customer', 'Cliente'], ['covers', 'Coperti'],
  ['pager', 'Cercapersone'], ['operator', 'Operatore'], ['orderNumber', 'Numero ordine'], ['time', 'Ora'],
];
function ProfileLayoutEditor({ layout, form, setForm, idPrefix }: { layout: ProfileLayout; form: ProfileForm; setForm: (next: ProfileForm) => void; idPrefix: string }) {
  const [activeSection, setActiveSection] = useState<FontSection>('header');
  const isReceipt = layout === 'receipt';
  const sectionName = profileSections.find((section) => section.key === activeSection)!.label;
  const sizeFields: Record<ProfileLayout, Record<FontSection, keyof ProfileForm>> = {
    internal: { header: 'header_size', orderInfo: 'order_info_size', items: 'items_size', footer: 'footer_size' },
    receipt: { header: 'receipt_header_size', orderInfo: 'receipt_order_info_size', items: 'receipt_items_size', footer: 'receipt_footer_size' },
  };
  const sizeField = sizeFields[layout][activeSection];
  const textField = activeSection === 'header' ? (isReceipt ? 'receipt_header_text' : 'header_text') : (isReceipt ? 'receipt_footer_text' : 'footer_text');

  return <section className={isReceipt ? 'space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4' : 'space-y-3 rounded-xl border border-slate-200 p-4'}>
    <div><h4 className="font-bold text-slate-900">{isReceipt ? 'Riepilogo cliente' : 'Comanda interna'}</h4><p className="text-sm text-slate-500">{isReceipt ? 'Layout con le voci e i prezzi dell’ordine.' : 'Layout della copia operativa destinata al reparto.'}</p></div>
    <nav role="tablist" aria-label={`Sezioni ${isReceipt ? 'riepilogo cliente' : 'comanda interna'}`} className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {profileSections.map((section) => <button key={section.key} id={`${idPrefix}-tab-${section.key}`} type="button" role="tab" aria-selected={activeSection === section.key} aria-controls={`${idPrefix}-panel-${section.key}`} onClick={() => setActiveSection(section.key)} className={`shrink-0 border-b-2 px-3 py-2 text-sm font-bold ${activeSection === section.key ? 'border-blue-700 text-blue-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{section.label}</button>)}
    </nav>
    <div role="tabpanel" id={`${idPrefix}-panel-${activeSection}`} aria-labelledby={`${idPrefix}-tab-${activeSection}`} className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm font-semibold">Dimensione {sectionName}<select value={form[sizeField] as TicketSize} onChange={(e) => setForm({ ...form, [sizeField]: e.target.value as TicketSize })} className="mt-1 w-full rounded-lg border bg-white p-2.5">{ticketSizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}</select></label>
        <label className="text-sm font-semibold">Font {sectionName}<select value={form.fonts[layout][activeSection]} onChange={(e) => setForm({ ...form, fonts: { ...form.fonts, [layout]: { ...form.fonts[layout], [activeSection]: e.target.value as 'A' | 'B' } } })} className="mt-1 w-full rounded-lg border bg-white p-2.5"><option value="A">Font A</option><option value="B">Font B</option></select></label>
      </div>
      <label className="flex items-center gap-2 rounded-lg bg-white p-3 text-sm font-semibold"><input type="checkbox" checked={form.uppercase_sections[layout][activeSection]} onChange={(e) => setForm({ ...form, uppercase_sections: { ...form.uppercase_sections, [layout]: { ...form.uppercase_sections[layout], [activeSection]: e.target.checked } } })} className="h-5 w-5"/> Stampa in maiuscolo</label>
      {(activeSection === 'header' || activeSection === 'footer') && <label className="block text-sm font-semibold">Testo {sectionName}<textarea maxLength={1000} rows={3} value={form[textField]} onChange={(e) => setForm({ ...form, [textField]: e.target.value })} placeholder="Testo facoltativo" className="mt-1 w-full rounded-lg border p-3 font-normal"/><span className="mt-1 block text-xs font-normal text-slate-500">Lascia vuoto per non stampare questa sezione.</span></label>}
      {activeSection === 'orderInfo' && <fieldset><legend className="font-bold">Dati da stampare</legend><div className="mt-2 grid grid-cols-2 gap-2">{printableFields.map(([field, label]) => <label key={field} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.visible_fields[layout][field]} onChange={(e) => setForm({ ...form, visible_fields: { ...form.visible_fields, [layout]: { ...form.visible_fields[layout], [field]: e.target.checked } } })}/>{label}</label>)}</div></fieldset>}
      {activeSection === 'items' && isReceipt && <label className="block text-sm font-semibold">Allineamento calcoli prezzi<select value={form.receipt_price_alignment} onChange={(e) => setForm({ ...form, receipt_price_alignment: e.target.value as 'left' | 'right' })} className="mt-1 w-full rounded-lg border bg-white p-2.5"><option value="right">Destra</option><option value="left">Sinistra</option></select></label>}
    </div>
  </section>;
}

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
    setEditProfileForm({ id: profile.id, name: profile.name, header_text: profile.header_text, footer_text: profile.footer_text, header_size: profile.header_size, order_info_size: profile.order_info_size, items_size: profile.items_size, footer_size: profile.footer_size, receipt_header_text: profile.receipt_header_text, receipt_footer_text: profile.receipt_footer_text, receipt_header_size: profile.receipt_header_size, receipt_order_info_size: profile.receipt_order_info_size, receipt_items_size: profile.receipt_items_size, receipt_footer_size: profile.receipt_footer_size, receipt_price_alignment: profile.receipt_price_alignment ?? 'right', fonts: profile.fonts ?? defaultFonts(), visible_fields: profile.visible_fields ?? defaultVisibleFields(), uppercase_sections: profile.uppercase_sections ?? defaultUppercaseSections() });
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
  const profileFields = (form: ProfileForm, setForm: (next: ProfileForm) => void, idPrefix: string) => <>
    <label className="block text-sm font-semibold">Nome profilo<input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="es. Interno, Esterno, Cucina" className="mt-1 w-full rounded-lg border p-2.5 font-normal" /></label>
    <ProfileLayoutEditor key={idPrefix + '-internal'} layout="internal" idPrefix={idPrefix + "-internal"} form={form} setForm={setForm} />
    <ProfileLayoutEditor key={idPrefix + '-receipt'} layout="receipt" idPrefix={idPrefix + "-receipt"} form={form} setForm={setForm} />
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
          {profileFields(profileForm, setProfileForm, 'new')}
          <button disabled={saving} className="flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50"><Plus size={18}/>{saving ? 'Salvataggio…' : 'Crea profilo'}</button>
        </form>
        <section className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white"><h3 className="p-4 font-bold">Profili configurati ({profiles.length})</h3>{profiles.length ? profiles.map((profile) => <article key={profile.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-bold">{profile.name}</p><p className="text-sm text-slate-500">{profile.printer_count} stampanti associate · Comanda interna: header {profile.header_text ? ticketSizeLabel(profile.header_size) : 'non attivo'}, footer {profile.footer_text ? ticketSizeLabel(profile.footer_size) : 'non attivo'} · Riepilogo cliente: header {profile.receipt_header_text ? ticketSizeLabel(profile.receipt_header_size) : 'non attivo'}, footer {profile.receipt_footer_text ? ticketSizeLabel(profile.receipt_footer_size) : 'non attivo'}</p></div><div className="flex gap-2"><button type="button" onClick={() => openEditProfile(profile)} className="flex items-center gap-2 rounded-lg border px-3 py-2 font-semibold"><Edit3 size={16}/> Modifica</button><button type="button" disabled={profile.printer_count > 0} title={profile.printer_count > 0 ? 'Riassegna prima le stampanti associate.' : undefined} onClick={() => { setError(''); setDeleteProfileTarget(profile); }} className="flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={16}/> Elimina</button></div></article>) : <p className="p-5 text-slate-500">Nessun profilo configurato.</p>}</section>
      </div>}
    </>}
    {editingPrinter && <AdminEditDialog title={`Modifica stampante · ${editingPrinter.name}`} saving={saving} onClose={() => setEditingPrinter(null)} onSubmit={(e) => void savePrinter(e, editPrinterForm, true)}>
      {printerFields(editPrinterForm, setEditPrinterForm, true)}{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
    </AdminEditDialog>}
    {editingProfile && <AdminEditDialog title={`Modifica profilo · ${editingProfile.name}`} saving={saving} onClose={() => setEditingProfile(null)} onSubmit={(e) => void saveProfile(e, editProfileForm, true)}>
      {profileFields(editProfileForm, setEditProfileForm, 'edit')}{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
    </AdminEditDialog>}
    {deletePrinterTarget && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h3 className="text-xl font-extrabold">Eliminare “{deletePrinterTarget.name}”?</h3><p className="mt-3 text-sm text-slate-600">La stampante non può essere eliminata se è assegnata a un reparto.</p>{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setDeletePrinterTarget(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={saving} onClick={() => void removePrinter()} className="rounded-lg bg-red-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">{saving ? 'Eliminazione…' : 'Elimina stampante'}</button></div></section></div>}
    {deleteProfileTarget && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h3 className="text-xl font-extrabold">Eliminare il profilo “{deleteProfileTarget.name}”?</h3><p className="mt-3 text-sm text-slate-600">I profili assegnati a una stampante non possono essere eliminati. Riassegna prima le stampanti.</p>{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setDeleteProfileTarget(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={saving || deleteProfileTarget.printer_count > 0} onClick={() => void removeProfile()} className="rounded-lg bg-red-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">{saving ? 'Eliminazione…' : 'Elimina profilo'}</button></div></section></div>}
  </main>;
}
