import { useEffect, useRef, useState } from 'react';
import { Trash2, Percent, ChevronDown, CreditCard, X } from 'lucide-react';
import { useOrderStore, type DiscountType } from '../store/useOrderStore';
import { ConfirmationDialog } from './MessageDialog';
import { flushDraft } from '../draftSync';


interface Props {
  onOrderSuccess: (msg: string) => void;
  onOrderError: (msg: string) => void;
  mobileLayout?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
}

const DISCOUNT_OPTIONS: { type: DiscountType; label: string }[] = [
  { type: 'NONE', label: 'Nessuno' },
  { type: 'FREE_DRINKS', label: 'Omaggio Bere' },
  { type: 'FREE_ALL', label: 'Omaggio Totale' },
  { type: 'PERCENTAGE', label: 'Sconto %' },
];

const cashSuggestions = (dueCents: number) => [...new Set([
  dueCents,
  Math.ceil(dueCents / 100) * 100,
  ...[500, 1000, 2000, 5000, 10000].filter((amount) => amount >= dueCents),
])].slice(0, 4);
const formatCashInput = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
const formatCashLabel = (cents: number) => (cents / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function CartSidebar({ onOrderSuccess, onOrderError, mobileLayout = false, isOpen = true, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [coversWarningOpen, setCoversWarningOpen] = useState(false);
  const [cashChangeOpen, setCashChangeOpen] = useState(false);
  const [satispay, setSatispay] = useState<{ enabled: boolean; eventId?: number; image?: string; hash?: string }>({ enabled: false });
  const [satispayOpen, setSatispayOpen] = useState(false);
  const [cashReceivedInput, setCashReceivedInput] = useState('');
  const [discountOpen, setDiscountOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<{ productId: number; variationId: number | null; variationName: string } | null>(null);
  const [variationApplyChoice, setVariationApplyChoice] = useState<{ productId: number; productName: string; fromId: number | null; toId: number | null; toName: string; quantity: number } | null>(null);
  const store = useOrderStore();
  const totals = store.getTotals();
  const selectedMode = store.orderModes.find((mode) => mode.id === store.selectedOrderModeId);
  const cartItems = store.items;
  const cartListRef = useRef<HTMLDivElement>(null);
  const cartRowsRef = useRef(new Map<string, HTMLDivElement>());
  const previousQuantitiesRef = useRef<Map<string, number> | null>(null);
  const dueCents = Math.round(totals.net * 100);
  const parsedCashReceived = cashReceivedInput ? Number(cashReceivedInput) : NaN;
  const cashReceivedCents = Number.isFinite(parsedCashReceived) ? Math.round(parsedCashReceived * 100) : NaN;

  const continueSubmit = () => {
    if (store.paymentMethod === 'SATISPAY') {
      setLoading(true);
      void fetch('/api/payment/satispay', { headers: { Authorization: `Bearer ${store.sessionToken}` }, cache: 'no-store' }).then(async (r) => {
        const data = await r.json(); if (!r.ok) throw new Error(data.error || 'Impossibile caricare Satispay.');
        if (!data.enabled || !data.image || !data.hash || data.eventId !== store.menuEventId) throw new Error('Satispay non è disponibile per la sagra attiva.');
        setSatispay(data); if (totals.net > 0) setSatispayOpen(true); else await submitOrder();
      }).catch((e) => onOrderError(e.message)).finally(() => setLoading(false));
      return;
    }
    if (store.cashChangeEnabled && store.paymentMethod === 'CASH' && totals.net > 0) {
      setCashReceivedInput('');
      setCashChangeOpen(true);
      return;
    }
    void submitOrder();
  };

  useEffect(() => {
    if (!paymentOpen || !store.sessionToken) return;
    let active = true;
    fetch('/api/payment/satispay', { headers: { Authorization: `Bearer ${store.sessionToken}` }, cache: 'no-store' }).then((r) => r.ok ? r.json() : { enabled: false }).then((data) => { if (active) setSatispay(data); }).catch(() => { if (active) setSatispay({ enabled: false }); });
    return () => { active = false; };
  }, [paymentOpen, store.sessionToken, store.menuEventId]);

  useEffect(() => {
    const previousQuantities = previousQuantitiesRef.current;
    const nextQuantities = new Map<string, number>();
    let changedKey: string | null = null;
    cartItems.forEach((item) => {
      const key = `${item.product.id}:${item.variationId ?? 'none'}`;
      nextQuantities.set(key, item.quantity);
      if (!previousQuantities || item.quantity > (previousQuantities.get(key) ?? 0)) changedKey = key;
    });
    previousQuantitiesRef.current = nextQuantities;

    if (changedKey) {
      const targetKey = changedKey;
      window.requestAnimationFrame(() => {
        const list = cartListRef.current;
        const row = cartRowsRef.current.get(targetKey);
        if (!list || !row) return;
        const listRect = list.getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        if (rowRect.bottom > listRect.bottom) list.scrollTo({ top: list.scrollTop + rowRect.bottom - listRect.bottom, behavior: 'smooth' });
        else if (rowRect.top < listRect.top) list.scrollTo({ top: list.scrollTop + rowRect.top - listRect.top, behavior: 'smooth' });
      });
    }
  }, [cartItems]);

  const handleSubmit = async () => {
    if (!selectedMode) { onOrderError('Seleziona una modalità d’ordine abilitata.'); return; }
    if (selectedMode.requires_table && !store.tableNumber.trim()) { onOrderError('Inserisci il numero del tavolo.'); return; }
    if (selectedMode.requires_customer && !store.customerName.trim()) { onOrderError('Inserisci il nome del cliente.'); return; }
    if (selectedMode.requires_covers && (!Number.isInteger(store.covers) || store.covers < 0)) { onOrderError('Inserisci un numero di coperti valido (zero o superiore).'); return; }
    if (selectedMode.requires_pager && !/^\d{1,12}$/.test(store.pickupCode)) { onOrderError('Inserisci un numero cercapersone valido, composto da 1 a 12 cifre.'); return; }
    if (store.items.length === 0) {
      onOrderError('Il carrello è vuoto.');
      return;
    }
    if (store.items.some((item) => item.product.variation_required && item.variationId === null)) {
      onOrderError('Seleziona una variazione per tutti gli articoli che la richiedono.');
      return;
    }

    if (selectedMode.requires_covers && store.covers === 0) {
      setCoversWarningOpen(true);
      return;
    }

    continueSubmit();
  };

  const submitOrder = async (receivedCents?: number, confirmedSatispay?: { eventId: number; hash: string; amountCents: number }) => {
    if (!selectedMode) return;
    setLoading(true);
    store.setOrderSubmitting(true);
    try {
      if (!await flushDraft()) throw new Error(useOrderStore.getState().draftSyncStatus === 'completed' ? 'Questa bozza è già stata confermata. Controlla lo storico prima di procedere.' : 'Impossibile sincronizzare la bozza. Controlla la connessione prima di confermare.');
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${store.sessionToken}` },
        body: JSON.stringify({
          userId: store.userId,
          draftId: store.draftId,
          orderModeId: selectedMode.id,
          tableNumber: selectedMode.requires_table ? store.tableNumber.trim() : null,
          customerName: selectedMode.requires_customer ? store.customerName.trim() : null,
          covers: selectedMode.requires_covers ? store.covers : 0,
          pickupCode: selectedMode.requires_pager ? store.pickupCode : null,
          discountType: store.discountType,
          discountPercentage: store.discountPercentage,
          discountReason: store.discountReason,
          paymentMethod: store.paymentMethod,
          cashReceivedCents: receivedCents,
          satispayConfirmed: Boolean(confirmedSatispay),
          satispayEventId: confirmedSatispay?.eventId,
          satispayQrHash: confirmedSatispay?.hash,
          satispayAmountCents: confirmedSatispay?.amountCents,
          items: store.items.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            variationId: i.variationId,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Errore invio ordine');

      if (useOrderStore.getState().sessionToken !== store.sessionToken) return;

      store.clearOrder();
      onClose?.();
      onOrderSuccess(`Ordine #${data.dailyNumber} inviato in stampa!`);
    } catch (err: any) {
      onOrderError(err.message);
    } finally {
      setLoading(false);
      if (useOrderStore.getState().sessionToken === store.sessionToken) useOrderStore.getState().setOrderSubmitting(false);
    }
  };

  if (mobileLayout && !isOpen) return null;

  const discountLabel = DISCOUNT_OPTIONS.find((option) => option.type === store.discountType)?.label ?? 'Nessuno';

  return (
    <>
    {coversWarningOpen && <ConfirmationDialog title="Coperti pari a zero" message="Per questo ordine hai indicato 0 coperti. Vuoi proseguire con la conferma e la stampa?" cancelLabel="Annulla" confirmLabel="Conferma e stampa" onCancel={() => setCoversWarningOpen(false)} onConfirm={() => { setCoversWarningOpen(false); continueSubmit(); }}/>}
    {mobileLayout && <button type="button" aria-label="Chiudi carrello" onClick={onClose} className="fixed inset-0 z-40 bg-slate-950/50"/>}
    <div className={mobileLayout ? 'fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-2xl bg-white p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl' : 'lg:col-span-5 lg:sticky lg:top-3 lg:h-[calc(100dvh-5rem)] lg:min-h-0 bg-white rounded-xl shadow-sm p-3 flex flex-col overflow-hidden'}>
      <div className={mobileLayout ? '' : 'flex min-h-0 flex-1 flex-col'}>
        <div className="flex items-center justify-between border-b pb-2 mb-2">
          <h2 className="font-bold text-base">Riepilogo Comanda</h2>
          <div className="flex items-center gap-3">
          {mobileLayout && <button type="button" onClick={onClose} aria-label="Chiudi carrello" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><X size={20}/></button>}
          {store.items.length > 0 && (
            <button
              onClick={() => { store.clearOrder(); setEditingItem(null); }}
              className="text-xs text-red-600 font-semibold flex items-center gap-1"
            >
              <Trash2 size={14} /> Svuota
            </button>
          )}
          </div>
        </div>

        {store.items.length === 0 ? (
          <p className="text-slate-400 text-center py-8 text-sm">
            Tocca i piatti a sinistra per aggiungerli
          </p>
        ) : (
          <div ref={cartListRef} className={mobileLayout ? 'space-y-2 max-h-[300px] overflow-y-auto pr-1' : 'space-y-2 min-h-0 flex-1 overflow-y-auto pr-1'}>
            {store.items.map(({ product, quantity, variationId, variationName }) => (
              <div key={`${product.id}:${variationId ?? 'none'}`} ref={(element) => { const key = `${product.id}:${variationId ?? 'none'}`; if (element) cartRowsRef.current.set(key, element); else cartRowsRef.current.delete(key); }} className="border rounded-lg p-2 bg-slate-50">
                <div className="flex items-center justify-between">
                  <button type="button" disabled={!product.variations?.length} onClick={() => setEditingItem({ productId: product.id, variationId, variationName })} className="text-left font-bold text-sm disabled:text-slate-600">
                    {product.name}
                    {variationName && <span className="block text-xs font-medium text-blue-700">{variationName}</span>}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => store.updateQty(product.id, variationId, -1)}
                      className="w-7 h-7 bg-white border rounded font-bold"
                    >
                      -
                    </button>
                    <span className="font-bold w-5 text-center">{quantity}</span>
                    <button
                      onClick={() => store.updateQty(product.id, variationId, 1)}
                      className="w-7 h-7 bg-white border rounded font-bold"
                    >
                      +
                    </button>
                    <span className="font-bold text-sm min-w-16 text-right">
                      € {((Number(product.price) + Number(product.variations.find((v) => v.id === variationId)?.price_delta ?? 0)) * quantity).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 shrink-0 space-y-3 border-t pt-3">
        <div>
          <button type="button" aria-expanded={discountOpen} onClick={() => setDiscountOpen((open) => !open)} className={`flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 ${mobileLayout ? 'py-3' : 'py-2'} text-left text-sm font-bold text-slate-700`}><span className="flex items-center gap-2"><Percent size={16}/> Sconti e omaggi{store.discountType !== 'NONE' ? ` · ${discountLabel}` : ''}</span><ChevronDown size={18} className={`transition-transform ${discountOpen ? 'rotate-180' : ''}`}/></button>
          {discountOpen && <>
          <div className="grid grid-cols-2 gap-1.5">
            {DISCOUNT_OPTIONS.map((opt) => (
              <button
                key={opt.type}
                type="button"
                onClick={() =>
                  store.setDiscount(
                    opt.type,
                    opt.type === 'PERCENTAGE' ? 20 : 0,
                    store.discountReason
                  )
                }
                className={`py-2 px-2 rounded-lg text-xs font-bold border ${
                  store.discountType === opt.type
                    ? 'bg-amber-500 text-white border-amber-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {store.discountType === 'PERCENTAGE' && (
            <div className="flex items-center gap-2 mt-2">
              {[10, 20, 30, 50].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => store.setDiscount('PERCENTAGE', p, store.discountReason)}
                  className={`px-3 py-1 rounded font-bold text-xs ${
                    store.discountPercentage === p ? 'bg-slate-800 text-white' : 'bg-slate-200'
                  }`}
                >
                  {p}%
                </button>
              ))}
            </div>
          )}
          </>}
        </div>

        <div className="bg-slate-100 p-3 rounded-lg space-y-1 text-sm">
          {totals.discount > 0 && (
            <div className="flex justify-between text-amber-700 font-semibold">
              <span>Sconto applicato:</span>
              <span>- € {totals.discount.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between text-xl font-extrabold text-slate-900">
            <span>TOTALE DA PAGARE:</span>
            <span>€ {totals.net.toFixed(2)}</span>
          </div>
        </div>

        <div>
          <button type="button" aria-expanded={paymentOpen} onClick={() => setPaymentOpen((open) => !open)} className={`flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 ${mobileLayout ? 'py-3' : 'py-2'} text-left text-sm font-bold text-slate-700`}><span className="flex items-center gap-2"><CreditCard size={16}/> Pagamento · {store.paymentMethod === 'POS' ? 'POS / Carta' : store.paymentMethod === 'SATISPAY' ? 'Satispay' : 'Contanti'}</span><ChevronDown size={18} className={`transition-transform ${paymentOpen ? 'rotate-180' : ''}`}/></button>
          {paymentOpen && <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => store.setPaymentMethod('CASH')}
            className={`${mobileLayout ? 'py-2.5' : 'py-1.5'} rounded-lg font-bold border-2 ${
              store.paymentMethod === 'CASH'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 text-slate-600'
            }`}
          >
            CONTANTI
          </button>
          <button
            type="button"
            onClick={() => store.setPaymentMethod('POS')}
            className={`${mobileLayout ? 'py-2.5' : 'py-1.5'} rounded-lg font-bold border-2 ${
              store.paymentMethod === 'POS'
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-200 text-slate-600'
            }`}
          >
            POS / CARTA
          </button>
          {(satispay.enabled || store.paymentMethod === 'SATISPAY') && <button type="button" onClick={() => store.setPaymentMethod('SATISPAY')} className={`rounded-lg border-2 font-bold ${mobileLayout ? 'py-2.5' : 'py-1.5'} ${store.paymentMethod === 'SATISPAY' ? 'border-red-600 bg-red-50 text-red-800' : 'border-slate-200 text-slate-600'}`}>SATISPAY</button>}
          </div>}
        </div>

        <button
          disabled={loading}
          onClick={handleSubmit}
          className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-lg rounded-xl shadow-md disabled:opacity-50"
        >
          {loading ? 'INVIO IN CORSO...' : 'CONFERMA E STAMPA COMANDA'}
        </button>
      </div>

      {satispayOpen && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="satispay-title"><section className="max-h-[95dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-center shadow-2xl"><h2 id="satispay-title" className="text-xl font-extrabold">Pagamento Satispay</h2><p className="mt-2 text-sm font-semibold text-slate-600">TOTALE DA PAGARE</p><p className="text-3xl font-extrabold">€ {formatCashLabel(dueCents)}</p><img src={satispay.image} alt="QR code Satispay dell’attività" className="mx-auto my-3 max-h-[35dvh] max-w-full bg-white p-2 object-contain"/><p className="text-sm text-slate-700">Il cliente inquadra il codice, inserisce l’importo e conferma. Verifica l’incasso su Satispay Business prima di proseguire.</p><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setSatispayOpen(false)} className="rounded-xl border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={loading || !satispay.eventId || !satispay.hash} onClick={() => { if (!satispay.eventId || !satispay.hash) return; setSatispayOpen(false); void submitOrder(undefined, { eventId: satispay.eventId, hash: satispay.hash, amountCents: dueCents }); }} className="rounded-xl bg-emerald-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">Pagamento verificato</button></div></section></div>}
      {cashChangeOpen && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="cash-change-title">
        <section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl md:p-6">
          <h2 id="cash-change-title" className="text-xl font-extrabold text-slate-900">Importo ricevuto</h2>
          <p className="mt-1 text-sm text-slate-600">Totale da pagare: <strong>€ {totals.net.toFixed(2)}</strong>. Inserisci quanto hai incassato per calcolare il resto.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {cashSuggestions(dueCents).map((amount, index) => <button key={`${amount}-${index}`} type="button" onClick={() => setCashReceivedInput(formatCashInput(amount))} className={`rounded-xl border px-3 py-3 text-base font-bold ${cashReceivedCents === amount ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
              {amount === dueCents ? 'Importo esatto · ' : ''}€ {formatCashLabel(amount)}
            </button>)}
          </div>
          <label className="mt-4 block text-sm font-bold text-slate-700">Importo ricevuto (€)
            <input autoFocus inputMode="decimal" type="text" value={cashReceivedInput} onChange={(event) => {
              const normalized = event.target.value.replace(',', '.').replace(/[^\d.]/g, '');
              const [whole, ...decimals] = normalized.split('.');
              setCashReceivedInput(decimals.length ? `${whole}.${decimals.join('').slice(0, 2)}` : whole);
            }} placeholder="es. 20,00" className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-2xl font-extrabold tabular-nums" />
          </label>
          {Number.isFinite(cashReceivedCents) && cashReceivedCents >= dueCents ? <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-center text-emerald-900"><span className="block text-sm font-semibold">RESTO DA CONSEGNARE</span><strong className="mt-1 block text-4xl tabular-nums">€ {((cashReceivedCents - dueCents) / 100).toFixed(2)}</strong></div> : <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">{Number.isFinite(cashReceivedCents) ? `Importo insufficiente: mancano € ${((dueCents - cashReceivedCents) / 100).toFixed(2)}.` : 'Seleziona un taglio o inserisci l’importo ricevuto.'}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setCashChangeOpen(false)} disabled={loading} className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold text-slate-700">Annulla</button>
            <button type="button" disabled={loading || !Number.isFinite(cashReceivedCents) || cashReceivedCents < dueCents} onClick={() => { setCashChangeOpen(false); void submitOrder(cashReceivedCents); }} className="rounded-xl bg-emerald-700 px-5 py-2.5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{loading ? 'Invio…' : 'Conferma e stampa'}</button>
          </div>
        </section>
      </div>}

      {editingItem && (() => {
        const item = store.items.find((line) => line.product.id === editingItem.productId && line.variationId === editingItem.variationId);
        if (!item) return null;
        const variations = item.product.variations ?? [];
        const variationOptions = [
          ...(item.product.variation_required ? [] : [{ label: 'Senza variazione', id: null as number | null, name: '' }]),
          ...variations.map((value) => ({ label: `${value.name}${Number(value.price_delta) > 0 ? ` (+€ ${Number(value.price_delta).toFixed(2)})` : ''}`, id: value.id, name: value.name })),
        ];
        return (
          <div className="fixed inset-0 z-[60] bg-slate-950/50 p-4 flex items-center justify-center" onClick={() => setEditingItem(null)}>
            <section role="dialog" aria-modal="true" aria-labelledby="variation-dialog-title" onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
              <h3 id="variation-dialog-title" className="text-lg font-extrabold">Variazione · {item.product.name}</h3>
              <p className="mt-1 text-sm text-slate-500">Scegli una variazione. Se la riga contiene più unità, potrai applicarla a tutta la quantità o a una sola unità.</p>
              {variations.length ? <div className="mt-4 grid grid-cols-1 gap-2">
                {variationOptions.map((option) => (
                  <button key={option.id ?? 'none'} type="button" disabled={option.id === editingItem.variationId} onClick={() => {
                    if (item.quantity > 1) {
                      setVariationApplyChoice({ productId: item.product.id, productName: item.product.name, fromId: editingItem.variationId, toId: option.id, toName: option.name, quantity: item.quantity });
                    } else {
                      store.moveOneToVariation(item.product.id, editingItem.variationId, option.id, option.name);
                      setEditingItem(null);
                    }
                  }} className={`rounded-xl border px-4 py-3 text-left font-semibold ${option.id === editingItem.variationId ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-slate-200 hover:bg-slate-50'}`}>
                    {option.label}{option.id === editingItem.variationId ? ' · attuale' : ''}
                  </button>
                ))}
              </div> : <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Questo articolo non ha variazioni configurate.</p>}
              <button type="button" onClick={() => setEditingItem(null)} className="mt-4 w-full rounded-xl bg-slate-900 px-4 py-3 font-bold text-white">Chiudi</button>
            </section>
          </div>
        );
      })()}
      {variationApplyChoice && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setVariationApplyChoice(null)}>
        <section role="dialog" aria-modal="true" aria-labelledby="variation-quantity-title" onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
          <h3 id="variation-quantity-title" className="text-lg font-extrabold">A quante unità applicare la variazione?</h3>
          <p className="mt-2 text-sm text-slate-600">{variationApplyChoice.productName} · {variationApplyChoice.toName || 'Senza variazione'}: scegli se applicarla a una sola unità o a tutta la quantità.</p>
          <div className="mt-5 grid gap-2">
            <button type="button" onClick={() => {
              store.moveOneToVariation(variationApplyChoice.productId, variationApplyChoice.fromId, variationApplyChoice.toId, variationApplyChoice.toName);
              setVariationApplyChoice(null); setEditingItem(null);
            }} className="rounded-xl bg-blue-700 px-4 py-3 text-left font-bold text-white">Solo un’unità</button>
            <button type="button" onClick={() => {
              store.moveAllToVariation(variationApplyChoice.productId, variationApplyChoice.fromId, variationApplyChoice.toId, variationApplyChoice.toName);
              setVariationApplyChoice(null); setEditingItem(null);
            }} className="rounded-xl border border-slate-300 px-4 py-3 text-left font-bold text-slate-800">Tutta la quantità · {variationApplyChoice.quantity}</button>
            <button type="button" onClick={() => setVariationApplyChoice(null)} className="rounded-xl px-4 py-3 font-semibold text-slate-600">Annulla</button>
          </div>
        </section>
      </div>}
    </div>
    </>
  );
}
