import { useState } from 'react';
import { Trash2, Percent, ChevronDown, X } from 'lucide-react';
import { useOrderStore, type DiscountType } from '../store/useOrderStore';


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

export function CartSidebar({ onOrderSuccess, onOrderError, mobileLayout = false, isOpen = true, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<{ productId: number; variationId: number | null; variationName: string } | null>(null);
  const store = useOrderStore();
  const totals = store.getTotals();

  const handleSubmit = async () => {
    if (!store.tableNumber.trim() || !store.customerName.trim()) {
      onOrderError('Inserisci Numero Tavolo e Nome Cliente!');
      return;
    }
    if (store.items.length === 0) {
      onOrderError('Il carrello è vuoto.');
      return;
    }
    if (store.items.some((item) => item.product.variation_required && item.variationId === null)) {
      onOrderError('Seleziona una variazione per tutti gli articoli che la richiedono.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${store.sessionToken}` },
        body: JSON.stringify({
          userId: store.userId,
          tableNumber: store.tableNumber.trim(),
          customerName: store.customerName.trim(),
          covers: store.covers,
          discountType: store.discountType,
          discountPercentage: store.discountPercentage,
          discountReason: store.discountReason,
          paymentMethod: store.paymentMethod,
          items: store.items.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            variationId: i.variationId,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Errore invio ordine');

      store.clearOrder();
      onClose?.();
      onOrderSuccess(`Ordine #${data.dailyNumber} inviato in stampa!`);
    } catch (err: any) {
      onOrderError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (mobileLayout && !isOpen) return null;

  const discountLabel = DISCOUNT_OPTIONS.find((option) => option.type === store.discountType)?.label ?? 'Nessuno';

  return (
    <>
    {mobileLayout && <button type="button" aria-label="Chiudi carrello" onClick={onClose} className="fixed inset-0 z-40 bg-slate-950/50"/>}
    <div className={mobileLayout ? 'fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-2xl bg-white p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl' : 'lg:col-span-5 bg-white rounded-xl shadow-sm p-3 flex flex-col justify-between'}>
      <div>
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
          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {store.items.map(({ product, quantity, variationId, variationName }) => (
              <div key={`${product.id}:${variationId ?? 'none'}`} className="border rounded-lg p-2 bg-slate-50">
                <div className="flex items-center justify-between">
                  <button type="button" disabled={!product.variations?.length} onClick={() => setEditingItem({ productId: product.id, variationId, variationName })} className="text-left font-bold text-sm underline decoration-dotted underline-offset-2 disabled:no-underline disabled:text-slate-600">
                    {product.name}
                    <span className="block text-xs font-medium text-blue-700">{variationName || (product.variations?.length ? 'Tocca per aggiungere una variazione' : 'Nessuna variazione')}</span>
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
                    <span className="font-bold text-sm w-16 text-right">
                      € {(Number(product.price) * quantity).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="border-t pt-3 mt-3 space-y-3">
        <div>
          {mobileLayout ? <button type="button" aria-expanded={discountOpen} onClick={() => setDiscountOpen((open) => !open)} className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 py-3 text-left text-sm font-bold text-slate-700"><span className="flex items-center gap-2"><Percent size={16}/> Sconti e omaggi{store.discountType !== 'NONE' ? ` · ${discountLabel}` : ''}</span><ChevronDown size={18} className={`transition-transform ${discountOpen ? 'rotate-180' : ''}`}/></button> : <span className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1 mb-1.5"><Percent size={14} /> Sconti e Omaggi</span>}
          {(!mobileLayout || discountOpen) && <>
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
          <div className="flex justify-between text-slate-600">
            <span>Subtotale Lordo:</span>
            <span>€ {totals.gross.toFixed(2)}</span>
          </div>
          {totals.discount > 0 && (
            <div className="flex justify-between text-amber-700 font-semibold">
              <span>Sconto applicato:</span>
              <span>- € {totals.discount.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between text-xl font-extrabold text-slate-900 pt-1 border-t border-slate-300">
            <span>TOTALE DA PAGARE:</span>
            <span>€ {totals.net.toFixed(2)}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => store.setPaymentMethod('CASH')}
            className={`py-2.5 rounded-lg font-bold border-2 ${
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
            className={`py-2.5 rounded-lg font-bold border-2 ${
              store.paymentMethod === 'POS'
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-200 text-slate-600'
            }`}
          >
            POS / CARTA
          </button>
        </div>

        <button
          disabled={loading}
          onClick={handleSubmit}
          className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-lg rounded-xl shadow-md disabled:opacity-50"
        >
          {loading ? 'INVIO IN CORSO...' : 'CONFERMA E STAMPA COMANDA'}
        </button>
      </div>

      {editingItem && (() => {
        const item = store.items.find((line) => line.product.id === editingItem.productId && line.variationId === editingItem.variationId);
        if (!item) return null;
        const variations = item.product.variations ?? [];
        const variationOptions = [
          ...(item.product.variation_required ? [] : [{ label: 'Senza variazione', id: null as number | null, name: '' }]),
          ...variations.map((value) => ({ label: value.name, id: value.id, name: value.name })),
        ];
        return (
          <div className="fixed inset-0 z-[60] bg-slate-950/50 p-4 flex items-center justify-center" onClick={() => setEditingItem(null)}>
            <section role="dialog" aria-modal="true" aria-labelledby="variation-dialog-title" onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
              <h3 id="variation-dialog-title" className="text-lg font-extrabold">Variazione · {item.product.name}</h3>
              <p className="mt-1 text-sm text-slate-500">Scegli una variazione per una porzione. Le quantità restanti rimangono su questa riga.</p>
              {variations.length ? <div className="mt-4 grid grid-cols-1 gap-2">
                {variationOptions.map((option) => (
                  <button key={option.id ?? 'none'} type="button" disabled={option.id === editingItem.variationId} onClick={() => {
                    store.moveOneToVariation(item.product.id, editingItem.variationId, option.id, option.name);
                    setEditingItem(null);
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
    </div>
    </>
  );
}
