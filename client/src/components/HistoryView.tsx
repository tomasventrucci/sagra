import { useState } from 'react';
import { Printer, X } from 'lucide-react';

interface OrderItemSummary {
  product_name: string;
  quantity: number;
  unit_price: number | string;
  variation_name: string | null;
  is_beverage: boolean;
}

interface OrderSummary {
  id: number;
  daily_number: number;
  table_number: string | null;
  customer_name: string | null;
  covers: number;
  order_mode_name: string;
  pickup_code: string | null;
  payment_method: string;
  discount_type: string;
  discount_amount: number | string;
  net_total: string | number;
  created_at: string;
  status: string;
  items: OrderItemSummary[];
}

interface Props {
  orders: OrderSummary[];
  onReprint: (orderId: number) => Promise<void>;
}

const discountLabels: Record<string, string> = { FREE_DRINKS: 'Omaggio bere', FREE_ALL: 'Omaggio totale', PERCENTAGE: 'Sconto %' };

export function HistoryView({ orders, onReprint }: Props) {
  const [reprintingId, setReprintingId] = useState<number | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const selectedOrder = orders.find((order) => order.id === selectedOrderId) ?? null;
  const validOrders = orders.filter((order) => order.status !== 'CANCELLED');
  const totalDiscounts = validOrders.reduce((total, order) => total + Number(order.discount_amount ?? 0), 0);
  const totalCovers = validOrders.reduce((total, order) => total + Number(order.covers ?? 0), 0);
  const cashToRemit = validOrders.reduce((total, order) => total + (order.payment_method === 'CASH' ? Number(order.net_total) : 0), 0);

  return (
    <main className="p-4 max-w-4xl mx-auto w-full space-y-4">
      <header><h2 className="font-bold text-lg">I Miei Ordini della Serata</h2><p className="text-sm text-slate-500">Ordini della sagra attiva, dal più recente.</p></header>
      <section aria-label="Riepilogo personale della sagra attiva" className="grid grid-cols-3 gap-2 sm:gap-3">
        <article className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs font-semibold text-slate-500">Ordini</p><p className="mt-1 text-xl font-extrabold">{validOrders.length}</p></article>
        <article className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs font-semibold text-slate-500">Coperti</p><p className="mt-1 text-xl font-extrabold">{totalCovers}</p></article>
        <article className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs font-semibold text-slate-500">Sconti / omaggi</p><p className="mt-1 text-lg font-extrabold">€ {totalDiscounts.toFixed(2)}</p></article>
        <article className="col-span-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-xs font-bold text-emerald-800">Contante netto · sagra attiva</p><p className="mt-1 text-2xl font-extrabold text-emerald-900">€ {cashToRemit.toFixed(2)}</p><p className="mt-1 text-xs text-emerald-800">Totale cumulativo dell’edizione attiva; il sistema non separa ancora i turni.</p></article>
      </section>
      {orders.length === 0 ? (
        <p className="text-slate-500">Nessun ordine registrato in questa sessione.</p>
      ) : (
        orders.map((ord) => (
          <article key={ord.id} className="rounded-xl bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" onClick={() => setSelectedOrderId(ord.id)} aria-label={`Apri riepilogo ordine ${ord.table_number ? `tavolo ${ord.table_number}` : ord.order_mode_name}${ord.customer_name ? `, ${ord.customer_name}` : ''}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg text-left">
                <div className="min-w-0">
                  <p className="truncate text-lg font-extrabold text-slate-900">{ord.table_number ? `Tavolo ${ord.table_number}` : ord.order_mode_name}{ord.customer_name ? ` · ${ord.customer_name}` : ''}</p>
                  <p className="mt-1 text-xs font-medium text-slate-500">Ordine #{ord.daily_number} · {new Date(ord.created_at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}{ord.covers > 0 ? ` · Coperti ${ord.covers}` : ''}{ord.pickup_code ? ` · Cercapersone ${ord.pickup_code}` : ''}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1">{ord.payment_method === 'CASH' ? 'Contanti' : ord.payment_method === 'POS' ? 'POS' : ord.payment_method === 'SATISPAY' ? 'Satispay' : 'Da incassare'}</span>
                    {ord.discount_type !== 'NONE' && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">{discountLabels[ord.discount_type] ?? 'Sconto'} · € {Number(ord.discount_amount).toFixed(2)}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-xl font-extrabold">€ {Number(ord.net_total).toFixed(2)}</span>
                </div>
              </button>
              <button type="button" disabled={reprintingId !== null} onClick={async () => { setReprintingId(ord.id); try { await onReprint(ord.id); } finally { setReprintingId(null); } }} className="flex shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">
                <Printer size={16}/>{reprintingId === ord.id ? 'Invio…' : 'Ristampa comanda'}
              </button>
            </div>
          </article>
        ))
      )}
      {selectedOrder && (
        <div role="presentation" onClick={() => setSelectedOrderId(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6">
          <section role="dialog" aria-modal="true" aria-labelledby="history-order-title" onClick={(event) => event.stopPropagation()} className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-3 border-b border-slate-200 p-4 sm:p-5">
              <div className="min-w-0"><h2 id="history-order-title" className="truncate text-xl font-extrabold">{selectedOrder.table_number ? `Tavolo ${selectedOrder.table_number}` : selectedOrder.order_mode_name}{selectedOrder.customer_name ? ` · ${selectedOrder.customer_name}` : ''}</h2><p className="mt-1 text-sm text-slate-500">Ordine #{selectedOrder.daily_number} · {new Date(selectedOrder.created_at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}{selectedOrder.pickup_code ? ` · Cercapersone ${selectedOrder.pickup_code}` : ''}</p></div>
              <button type="button" onClick={() => setSelectedOrderId(null)} aria-label="Chiudi riepilogo ordine" className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20}/></button>
            </header>
            <div className="space-y-3 overflow-y-auto p-4 sm:p-5">
              <section className="rounded-xl border border-slate-200 p-3">
                <h3 className="font-bold text-slate-800">Coperti</h3><p className="mt-1 text-sm text-slate-600">{selectedOrder.covers} {selectedOrder.covers === 1 ? 'coperto' : 'coperti'}</p>
              </section>
              {([
                { title: 'Bere', items: selectedOrder.items?.filter((item) => item.is_beverage) ?? [] },
                { title: 'Cibo', items: selectedOrder.items?.filter((item) => !item.is_beverage) ?? [] }
              ]).map(({ title, items }) => (
                <section key={title} className="rounded-xl border border-slate-200 p-3">
                  <h3 className="font-bold text-slate-800">{title}</h3>
                  {items.length ? <ul className="mt-2 divide-y divide-slate-100">{items.map((item, index) => <li key={`${item.product_name}:${item.variation_name ?? ''}:${index}`} className="flex items-center justify-between gap-3 py-2 text-sm"><div className="min-w-0"><p className="font-semibold">{item.quantity} × {item.product_name}</p>{item.variation_name && <p className="mt-0.5 text-xs font-medium text-blue-700">{item.variation_name}</p>}</div><span className="shrink-0 font-semibold">€ {(Number(item.unit_price) * item.quantity).toFixed(2)}</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-400">Nessun articolo</p>}
                </section>
              ))}
            </div>
            <footer className="flex items-center justify-between border-t border-slate-200 p-4 sm:p-5"><span className="font-semibold text-slate-600">Totale ordine</span><span className="text-xl font-extrabold">€ {Number(selectedOrder.net_total).toFixed(2)}</span></footer>
          </section>
        </div>
      )}
    </main>
  );
}
