import { useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { Download, Printer, RefreshCw } from 'lucide-react';
import { downloadXlsx, type XlsxCell, type XlsxSheet } from '../utils/xlsxExport';

interface EventRecord { id: number; name: string; is_active: boolean; opened_at: string; closed_at: string | null; }
interface Operator { id: number; name: string; role?: string; is_active?: boolean; }
interface PrinterRecord { id: number; name: string; event_id: number; event_name: string; }
interface ProductSale { category_id: number; category_name: string; product_id: number; product_name: string; variation_name: string; quantity: number; gross_value: number; variation_value: number; remaining_stock: number; }
interface Report { totals: Record<string, number>; payments: Record<string, { amount: number; orders: number }>; discounts: Record<string, { amount: number; orders: number }>; products: ProductSale[]; operators: { user_id: number; operator_name: string; order_count: number; covers: number; gross_total: number; discount_total: number; cash_net: number; pos_net: number; satispay_net: number; unpaid: number }[]; }
const euro = (value: unknown) => `€ ${Number(value ?? 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const aggregateProductSales = (sales: ProductSale[]) => {
  const rows = new Map<string, ProductSale>();
  for (const sale of sales) {
    const key = `${sale.category_id}:${sale.product_id}:${sale.product_name}`;
    const existing = rows.get(key);
    if (existing) {
      existing.quantity += Number(sale.quantity);
      existing.gross_value = Number(existing.gross_value) + Number(sale.gross_value);
      existing.variation_value = Number(existing.variation_value) + Number(sale.variation_value);
    } else {
      rows.set(key, { ...sale, variation_name: '', quantity: Number(sale.quantity), gross_value: Number(sale.gross_value), variation_value: Number(sale.variation_value) });
    }
  }
  return [...rows.values()];
};

export function AdminStatsView({ token, onAuthExpired }: { token: string; onAuthExpired: () => void }) {
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [printers, setPrinters] = useState<PrinterRecord[]>([]);
  const [eventId, setEventId] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<number[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [printerId, setPrinterId] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [showVariationDetails, setShowVariationDetails] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/admin/reports/meta', { headers }).then(async (r) => {
      const data = await r.json();
      if (!r.ok) { if (r.status === 403) onAuthExpired(); throw new Error(data.error || 'Impossibile caricare i filtri.'); }
      if (!active) return;
      setEvents(data.events); setOperators(data.operators); setPrinters(data.printers);
      const activeEvent = data.events.find((event: EventRecord) => event.is_active) ?? data.events[0];
      if (activeEvent) setEventId(String(activeEvent.id));
      setSelectedUsers(data.operators.map((user: Operator) => user.id));
    }).catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Errore di connessione.'); });
    return () => { active = false; };
  }, [headers]);

  useEffect(() => {
    const printer = printers.find((item) => item.event_id === Number(eventId));
    setPrinterId(printer ? String(printer.id) : '');
  }, [eventId, printers]);

  const query = useMemo(() => {
    if (!eventId) return '';
    const params = new URLSearchParams({ eventId });
    if (operators.length) params.set('userIds', selectedUsers.join(','));
    if (from) params.set('from', new Date(from).toISOString());
    if (to) params.set('to', new Date(to).toISOString());
    return params.toString();
  }, [eventId, selectedUsers, operators.length, from, to]);

  const load = async () => {
    if (!query) return;
    setLoading(true); setError('');
    try {
      const response = await fetch(`/api/admin/reports/summary?${query}`, { headers }); const data = await response.json();
      if (!response.ok) { if (response.status === 403) onAuthExpired(); throw new Error(data.error || 'Impossibile caricare le statistiche.'); }
      setReport(data);
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, [query, headers]);
  useEffect(() => {
    const socket = io(); socket.on('order:created', () => { void load(); });
    return () => { socket.disconnect(); };
  }, [query, headers]);

  const selectedAll = operators.length > 0 && selectedUsers.length === operators.length;
  const setAll = () => setSelectedUsers(selectedAll ? [] : operators.map((u) => u.id));
  const toggleUser = (id: number) => setSelectedUsers((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const printReport = async (type: 'TOTALS' | 'SHIFT') => {
    setPrinting(true); setError(''); setNotice('');
    try {
      const payload = { type, printerId: Number(printerId), eventId: Number(eventId), userIds: operators.length ? selectedUsers.join(',') : undefined, from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(to).toISOString() : undefined, showVariationDetails };
      const response = await fetch('/api/admin/reports/print', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json(); if (!response.ok) { if (response.status === 403) onAuthExpired(); throw new Error(data.error || 'Stampa non riuscita.'); }
      setNotice(data.message || 'Report inviato alla stampante.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setPrinting(false); }
  };

  const cards = report ? [
    ['Valore lordo venduto', euro(report.totals.gross_total)], ['Sconti e omaggi', euro(report.totals.discount_total)],
    ['Incasso netto (contanti + POS)', euro(report.totals.paid_net)], ['Ordini emessi', String(report.totals.order_count ?? 0)],
    ['Coperti serviti', String(report.totals.covers ?? 0)], ['Scontrino medio', euro(report.totals.average_ticket)],
  ] : [];
  const discountLabels: Record<string, string> = { FREE_DRINKS: 'Omaggio bere', FREE_ALL: 'Omaggio totale', PERCENTAGE: 'Sconto percentuale' };
  const displayedProducts = report ? (showVariationDetails ? report.products : aggregateProductSales(report.products)) : [];
  const grouped = displayedProducts.reduce<Record<string, ProductSale[]>>((acc, row) => { (acc[row.category_name] ??= []).push(row); return acc; }, {});

  const exportXlsx = () => {
    if (!report || loading) return;
    const eventName = events.find((event) => event.id === Number(eventId))?.name ?? eventId;
    const operatorNames = operators.filter((operator) => selectedUsers.includes(operator.id)).map((operator) => operator.name).join(', ') || 'Nessuno';
    const safeEventName = String(eventName).replace(/[^a-z0-9_-]+/gi, '_');
    const filterRows: XlsxCell[][] = [
      [{ value: 'Sagra', style: 'header' }, eventName],
      ['Periodo', `${from || 'Inizio'} — ${to || 'Adesso'}`],
      ['Operatori selezionati', operatorNames],
      [],
    ];
    const articleRows: XlsxCell[][] = [
      ...filterRows,
      ['Categoria', 'Articolo', 'Tipo riga', 'Variazione', 'Quantità', 'Valore lordo (€)', 'Supplementi (€)', 'Giacenza attuale'],
      ['Servizio', 'Coperti', { value: 'Totale coperti', style: 'header' }, '', { value: Number(report.totals.covers ?? 0), style: 'integerBold' }, '', ''],
    ];
    const articleTotals = aggregateProductSales(report.products);
    for (const total of articleTotals) {
      articleRows.push([
        total.category_name, total.product_name, { value: 'Totale articolo', style: 'header' }, '',
        { value: Number(total.quantity), style: 'integerBold' }, { value: Number(total.gross_value), style: 'moneyBold' }, { value: Number(total.variation_value), style: 'moneyBold' },
        { value: Number(total.remaining_stock), style: 'integerBold' },
      ]);
      const details = report.products.filter((row) => row.category_id === total.category_id && row.product_id === total.product_id && row.product_name === total.product_name);
      if (details.some((row) => row.variation_name)) {
        for (const detail of details) articleRows.push([
          detail.category_name, detail.product_name, 'Dettaglio variazione', detail.variation_name || 'Senza variazione',
          { value: Number(detail.quantity), style: 'integer' }, { value: Number(detail.gross_value), style: 'money' }, { value: Number(detail.variation_value), style: 'money' }, '',
        ]);
      }
    }

    const paidTotal = (row: Report['operators'][number]) => Number(row.cash_net) + Number(row.pos_net) + Number(row.satispay_net);
    const operatorRows: XlsxCell[][] = [
      ...filterRows,
      ['Operatore', 'Ordini', 'Coperti', 'Valore lordo (€)', 'Sconti e omaggi (€)', 'Contanti (€)', 'POS (€)', 'Satispay (€)', 'Totale incassato (€)', 'Non pagato (€)'],
      ...report.operators.map((row): XlsxCell[] => [
        row.operator_name, { value: Number(row.order_count), style: 'integer' }, { value: Number(row.covers), style: 'integer' },
        { value: Number(row.gross_total), style: 'money' }, { value: Number(row.discount_total), style: 'money' },
        { value: Number(row.cash_net), style: 'money' }, { value: Number(row.pos_net), style: 'money' },
        { value: Number(row.satispay_net), style: 'money' },
        { value: paidTotal(row), style: 'moneyBold' }, { value: Number(row.unpaid), style: 'money' },
      ]),
      [] as XlsxCell[],
      ['Totale selezione', { value: Number(report.totals.order_count ?? 0), style: 'integerBold' }, { value: Number(report.totals.covers ?? 0), style: 'integerBold' },
        { value: Number(report.totals.gross_total ?? 0), style: 'moneyBold' }, { value: Number(report.totals.discount_total ?? 0), style: 'moneyBold' },
        { value: Number(report.payments.CASH?.amount ?? 0), style: 'moneyBold' }, { value: Number(report.payments.POS?.amount ?? 0), style: 'moneyBold' },
        { value: Number(report.payments.SATISPAY?.amount ?? 0), style: 'moneyBold' },
        { value: Number(report.totals.paid_net ?? 0), style: 'moneyBold' }, { value: Number(report.totals.unpaid_net ?? 0), style: 'moneyBold' }],
    ];
    const sheets: XlsxSheet[] = [
      { name: 'Articoli', rows: articleRows, headerRow: 5, columnWidths: [24, 32, 24, 24, 14, 20, 20] },
      { name: 'Operatori', rows: operatorRows, headerRow: 5, columnWidths: [28, 12, 12, 20, 22, 18, 18, 18, 24, 18] },
    ];
    downloadXlsx(`statistiche_${safeEventName}_${new Date().toISOString().slice(0, 10)}.xlsx`, sheets);
  };

  return <main className="p-4 max-w-7xl mx-auto w-full space-y-5">
    <header className="flex items-start justify-between gap-3"><div><h2 className="text-2xl font-extrabold text-slate-900">Statistiche</h2><p className="text-slate-500">Incassi, sconti, coperti e venduto aggiornati con i filtri selezionati.</p></div><button type="button" onClick={() => void load()} disabled={loading || !query} className="rounded-lg border border-slate-300 p-2.5 text-slate-700" aria-label="Aggiorna statistiche"><RefreshCw size={19} className={loading ? 'animate-spin' : ''}/></button></header>
    <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <label className="text-sm font-semibold text-slate-700">Serata / evento<select value={eventId} onChange={(e) => setEventId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5">{events.map((event) => <option key={event.id} value={event.id}>{event.name}{event.is_active ? ' · attiva' : ''}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-700">Da<input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/></label>
      <label className="text-sm font-semibold text-slate-700">A<input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/></label>
      <label className="text-sm font-semibold text-slate-700">Stampante report<select value={printerId} onChange={(e) => setPrinterId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5"><option value="">Seleziona</option>{printers.filter((p) => p.event_id === Number(eventId)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <fieldset className="md:col-span-2 xl:col-span-4"><legend className="text-sm font-bold text-slate-700 mb-2">Operatori inclusi</legend><div className="flex flex-wrap gap-2"><label className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium"><input type="checkbox" checked={selectedAll} onChange={setAll}/> Tutti gli operatori</label>{operators.map((operator) => <label key={operator.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium"><input type="checkbox" checked={selectedUsers.includes(operator.id)} onChange={() => toggleUser(operator.id)}/>{operator.name}{operator.is_active === false ? ' (disattivato)' : ''}</label>)}</div></fieldset>
    </section>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}{notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice}</p>}
    {report && <>
      <section className="grid grid-cols-2 xl:grid-cols-3 gap-3">{cards.map(([label, value]) => <article key={label} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-sm font-medium text-slate-500">{label}</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{value}</p></article>)}</section>
      <div className="grid lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-4"><h3 className="font-bold text-lg">Incassi per pagamento</h3><div className="mt-3 divide-y divide-slate-100">{[['CASH', 'Contanti'], ['POS', 'POS / carta'], ['SATISPAY', 'Satispay'], ['UNPAID', 'Da incassare']].map(([key, label]) => <div key={key} className="flex justify-between py-3"><span>{label}</span><strong>{euro(report.payments[key]?.amount)}</strong></div>)}</div><p className="mt-2 text-sm text-slate-500">Netto totale ordini: {euro(report.totals.net_total)}</p></section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4"><h3 className="font-bold text-lg">Sconti e omaggi</h3><div className="mt-3 divide-y divide-slate-100">{Object.entries(discountLabels).map(([key, label]) => <div key={key} className="flex justify-between py-3"><span>{label}</span><strong>{euro(report.discounts[key]?.amount)}</strong></div>)}</div></section>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4"><div><h3 className="font-bold text-lg">Articoli venduti per categoria</h3><p className="text-sm text-slate-500">Quantità comprensive degli articoli omaggiati; il valore è lordo prima degli sconti ordine.</p></div><label className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm font-semibold"><input type="checkbox" checked={showVariationDetails} onChange={(e) => setShowVariationDetails(e.target.checked)} className="h-5 w-5"/> Mostra dettaglio variazioni</label></div>{displayedProducts.length ? <div className="divide-y divide-slate-100">{Object.entries(grouped).map(([category, rows]) => <div key={category}><h4 className="bg-slate-50 px-4 py-2 font-bold text-slate-800">{category}</h4>{rows.map((row, i) => <div key={`${row.product_id}:${row.variation_name}:${i}`} className="grid grid-cols-[1fr_auto_auto] gap-3 px-4 py-3 text-sm"><span>{row.product_name}{showVariationDetails && <span className="block text-xs text-blue-700">Variazione: {row.variation_name || 'Senza variazione'}</span>}</span><span className="text-right">{row.quantity} pz · stock {row.remaining_stock}</span><strong className="text-right">{euro(row.gross_value)}<span className="block text-xs font-normal text-slate-500">di cui supplementi {euro(row.variation_value)}</span></strong></div>)}</div>)}</div> : <p className="p-5 text-slate-500">Nessun articolo venduto con questi filtri.</p>}</section>
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden"><div className="p-4 border-b border-slate-100"><h3 className="font-bold text-lg">Riepilogo operatori</h3></div>{report.operators.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left"><tr><th className="p-3">Operatore</th><th className="p-3">Ordini</th><th className="p-3">Coperti</th><th className="p-3">Sconti</th><th className="p-3">Contanti</th><th className="p-3">POS</th><th className="p-3">Satispay</th><th className="p-3">Incassato</th><th className="p-3">Non pagato</th></tr></thead><tbody className="divide-y">{report.operators.map((row) => <tr key={row.user_id}><td className="p-3 font-semibold">{row.operator_name}</td><td className="p-3">{row.order_count}</td><td className="p-3">{row.covers}</td><td className="p-3">{euro(row.discount_total)}</td><td className="p-3">{euro(row.cash_net)}</td><td className="p-3">{euro(row.pos_net)}</td><td className="p-3">{euro(row.satispay_net)}</td><td className="p-3 font-bold">{euro(Number(row.cash_net) + Number(row.pos_net) + Number(row.satispay_net))}</td><td className="p-3">{euro(row.unpaid)}</td></tr>)}</tbody></table></div> : <p className="p-5 text-slate-500">Nessun ordine registrato.</p>}</section>
      <div className="flex flex-wrap gap-3"><button type="button" disabled={loading || !report} onClick={exportXlsx} className="rounded-xl border border-slate-300 px-4 py-3 font-bold text-slate-800 disabled:opacity-50"><Download className="inline mr-2" size={18}/>Esporta Excel (.xlsx)</button><button type="button" disabled={printing || !printerId} onClick={() => void printReport('TOTALS')} className="rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-50"><Printer className="inline mr-2" size={18}/>{printing ? 'Invio…' : 'Stampa totali attuali'}</button><button type="button" disabled={printing || !printerId || !selectedUsers.length} onClick={() => void printReport('SHIFT')} className="rounded-xl border border-blue-700 px-4 py-3 font-bold text-blue-800 disabled:opacity-50"><Printer className="inline mr-2" size={18}/>{printing ? 'Invio…' : 'Stampa riepilogo operatori'}</button></div>
    </>}
  </main>;
}
