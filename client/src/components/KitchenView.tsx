import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { KitchenDisplayMode } from '../store/useOrderStore';

type Variant = { variationId: number | null; variationName: string; pending: number };
type KitchenProduct = { id: number; name: string; category_name: string; color_hex: string; variants: Variant[] };
type Queue = { eventId: number; eventName: string; products: KitchenProduct[]; lastDelivery: { id: string; product_name: string; variation_name: string } | null };

export function KitchenView({ token, displayMode, onError, onEventName }: { token: string; displayMode: KitchenDisplayMode; onError: (message: string) => void; onEventName: (name: string) => void }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<{ eventId: number; name: string } | null>(null);
  const sequence = useRef(0);
  const busyRef = useRef(false);
  const onErrorRef = useRef(onError);
  const onEventNameRef = useRef(onEventName);
  onErrorRef.current = onError;
  onEventNameRef.current = onEventName;

  const load = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const response = await fetch('/api/kitchen/queue', { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Impossibile caricare la coda cucina.');
      if (request === sequence.current) { setQueue(data); onEventNameRef.current(data.eventName); }
    } catch (error) {
      if (request === sequence.current) onErrorRef.current(error instanceof Error ? error.message : 'Impossibile caricare la coda cucina.');
    }
  }, [token]);

  useEffect(() => {
    void load();
    const socket = io();
    socket.on('connect', () => { setConnected(true); void load(); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('kitchen:updated', load);
    socket.on('sagra:activated', load);
    return () => { sequence.current++; socket.disconnect(); };
  }, [load]);

  const mutate = async (url: string, body?: unknown) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Operazione non riuscita.');
    } catch (error) { onErrorRef.current(error instanceof Error ? error.message : 'Operazione non riuscita.'); }
    finally { await load(); busyRef.current = false; setBusy(false); }
  };

  const categories = new Map<string, KitchenProduct[]>();
  queue?.products.forEach((product) => {
    const items = categories.get(product.category_name) ?? [];
    items.push(product);
    categories.set(product.category_name, items);
  });
  const activeCategory = selectedCategory && queue && selectedCategory.eventId === queue.eventId && categories.has(selectedCategory.name)
    ? selectedCategory.name : categories.keys().next().value;

  const productGrid = (products: KitchenProduct[]) => <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
    {products.flatMap((product) => (product.variants.length ? product.variants : [{ variationId: null, variationName: '', pending: 0 }]).map((variant) => <button key={`${product.id}:${variant.variationId ?? 'none'}`} type="button" disabled={busy || !connected || variant.pending <= 0} onClick={() => void mutate('/api/kitchen/deliver', { eventId: queue!.eventId, productId: product.id, variationId: variant.variationId })} style={{ borderColor: product.color_hex, backgroundColor: `color-mix(in srgb, ${product.color_hex} 18%, white)` }} className="flex min-h-36 flex-col items-start justify-between gap-2 rounded-xl border-2 p-3 text-left text-slate-900 shadow-sm disabled:cursor-default disabled:opacity-60">
      <span className="text-xs font-semibold">{product.category_name}</span><span className="text-lg font-bold leading-tight">{product.name}{(variant.variationName || product.variants.some((item) => item.variationId !== null)) && <span className="mt-1 block text-sm font-semibold">{variant.variationName || 'Senza variazione'}</span>}</span><span className="text-sm font-semibold"><strong className="mr-1 text-2xl">{variant.pending}</strong> da consegnare</span>
    </button>))}
  </div>;

  return <main className="mx-auto w-full max-w-7xl flex-1 p-3 sm:p-5">
    {!connected && <p role="status" className="mb-3 rounded-xl bg-amber-100 p-3 font-semibold text-amber-900">Connessione in tempo reale interrotta. Le consegne sono sospese fino al ripristino.</p>}
    {queue?.lastDelivery && <div className="mb-4 flex justify-end"><button type="button" disabled={busy || !connected} onClick={() => void mutate(`/api/kitchen/deliveries/${queue.lastDelivery!.id}/undo`)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">Annulla ultima consegna · {queue.lastDelivery.product_name}{queue.lastDelivery.variation_name ? ` · ${queue.lastDelivery.variation_name}` : ''}</button></div>}
    {!queue ? <p className="text-slate-500">Caricamento coda…</p> : queue.products.length === 0 ? <p className="rounded-xl bg-white p-5 text-slate-600">Nessun articolo assegnato per questa sagra. Chiedi all’amministratore di assegnarti gli articoli.</p> : displayMode === 'CATEGORIES' ? <div className="space-y-6">{Array.from(categories, ([name, products]) => <section key={name} aria-label={`Categoria ${name}`}><h3 className="mb-3 text-lg font-extrabold text-slate-900">{name}</h3>{productGrid(products)}</section>)}</div> : displayMode === 'TABS' ? <><nav aria-label="Categorie cucina" className="mb-4 flex gap-2 overflow-x-auto pb-1">{Array.from(categories, ([name, products]) => <button key={name} type="button" aria-pressed={name === activeCategory} onClick={() => setSelectedCategory({ eventId: queue.eventId, name })} style={{ borderColor: products[0].color_hex }} className={`min-h-11 shrink-0 rounded-xl border-2 px-4 py-2 font-bold ${name === activeCategory ? 'bg-slate-900 text-white' : 'bg-white text-slate-800'}`}>{name}</button>)}</nav>{activeCategory && productGrid(categories.get(activeCategory) ?? [])}</> : productGrid(queue.products)}
  </main>;
}
