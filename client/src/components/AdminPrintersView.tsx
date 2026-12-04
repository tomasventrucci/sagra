import { useEffect, useMemo, useState } from 'react';
import { Edit3, Printer, X } from 'lucide-react';

interface PrinterRecord { id: number; name: string; printer_ip: string; printer_port: number; codepage_byte: number; enable_buzzer: boolean; is_active: boolean; }
type PrinterForm = Omit<PrinterRecord, 'id' | 'is_active'> & { id?: number; is_active: boolean };
const empty: PrinterForm = { name: '', printer_ip: '', printer_port: 9100, codepage_byte: 19, enable_buzzer: true, is_active: true };
const exportPrinters = (printers: PrinterRecord[]) => {
  const quote = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows: unknown[][] = [['id_stampante', 'nome', 'ip', 'porta', 'codepage_byte', 'cicalino', 'attiva'], ...printers.map((p) => [p.id, p.name, p.printer_ip, p.printer_port, p.codepage_byte, p.enable_buzzer, p.is_active])];
  const blob = new Blob(['\ufeff' + rows.map((r) => r.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'stampanti.csv'; a.click(); URL.revokeObjectURL(url);
};

export function AdminPrintersView({ token, onAuthExpired }: { token: string; onAuthExpired: () => void }) {
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const [printers, setPrinters] = useState<PrinterRecord[]>([]);
  const [form, setForm] = useState<PrinterForm>(empty);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const load = async () => {
    const response = await fetch('/api/admin/printers', { headers }); const data = await response.json();
    if (response.status === 403) onAuthExpired();
    if (!response.ok) throw new Error(data.error || 'Impossibile caricare le stampanti.');
    setPrinters(data);
  };
  useEffect(() => { void load().catch((e) => setError(e.message)); }, [headers]);
  const edit = (p: PrinterRecord) => setForm({ id: p.id, name: p.name, printer_ip: p.printer_ip, printer_port: p.printer_port, codepage_byte: p.codepage_byte, enable_buzzer: p.enable_buzzer, is_active: p.is_active });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const { id, ...body } = form;
      const response = await fetch(id ? `/api/admin/printers/${id}` : '/api/admin/printers', { method: id ? 'PUT' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) { if (response.status === 403) onAuthExpired(); throw new Error(data?.error || 'Salvataggio stampante non riuscito.'); }
      setForm(empty); await load(); setNotice(id ? 'Stampante aggiornata.' : 'Stampante configurata.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };
  return <main className="p-4 max-w-5xl mx-auto w-full space-y-5">
    <header><h2 className="text-2xl font-extrabold text-slate-900">Gestione stampanti</h2><p className="text-slate-500">Configura le stampanti LAN da assegnare ai reparti.</p></header>
    <form onSubmit={submit} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 md:p-6 space-y-4">
      <div className="flex justify-between items-center"><h3 className="font-bold text-lg">{form.id ? 'Modifica stampante' : 'Nuova stampante'}</h3>{form.id && <button type="button" onClick={() => setForm(empty)} className="flex items-center gap-1 text-slate-500"><X size={18}/> Annulla</button>}</div>
      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="text-sm font-semibold">Nome<input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
        <label className="text-sm font-semibold">Indirizzo IP<input required placeholder="192.168.1.201" value={form.printer_ip} onChange={(e) => setForm({ ...form, printer_ip: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
        <label className="text-sm font-semibold">Porta<input required type="number" min="1" max="65535" value={form.printer_port} onChange={(e) => setForm({ ...form, printer_port: Number(e.target.value) })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
        <label className="text-sm font-semibold">Code page<input required type="number" min="0" max="255" value={form.codepage_byte} onChange={(e) => setForm({ ...form, codepage_byte: Number(e.target.value) })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
      </div>
      <div className="flex flex-wrap gap-5 text-sm font-medium"><label className="flex gap-2 items-center"><input type="checkbox" checked={form.enable_buzzer} onChange={(e) => setForm({ ...form, enable_buzzer: e.target.checked })}/> Attiva cicalino</label>{form.id && <label className="flex gap-2 items-center"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })}/> Stampante attiva</label>}</div>
      {error && <p role="alert" className="bg-red-50 text-red-700 p-3 rounded-lg">{error}</p>}{notice && <p role="status" className="bg-emerald-50 text-emerald-800 p-3 rounded-lg">{notice}</p>}
      <button disabled={saving} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? 'Salvataggio…' : form.id ? 'Salva stampante' : 'Configura stampante'}</button>
    </form>
    <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100"><div className="p-4 flex justify-between items-center"><h3 className="font-bold">Stampanti configurate ({printers.length})</h3><button type="button" onClick={() => exportPrinters(printers)} className="rounded-lg border px-3 py-2 text-sm font-semibold">Esporta CSV</button></div>{printers.length ? printers.map((p) => <article key={p.id} className="p-4 flex items-center justify-between gap-3"><div className="flex gap-3 items-center"><Printer className="text-slate-400"/><div><p className="font-bold">{p.name}{!p.is_active && <span className="ml-2 text-xs text-amber-700">Inattiva</span>}</p><p className="text-sm text-slate-500">{p.printer_ip}:{p.printer_port} · Code page {p.codepage_byte} · {p.enable_buzzer ? 'Cicalino attivo' : 'Senza cicalino'}</p></div></div><button type="button" onClick={() => edit(p)} className="rounded-lg border px-3 py-2 font-semibold flex items-center gap-2"><Edit3 size={16}/> Modifica</button></article>) : <p className="p-5 text-slate-500">Nessuna stampante configurata.</p>}</section>
  </main>;
}
