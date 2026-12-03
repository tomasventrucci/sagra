import { useState } from 'react';
import { Trash2, Percent } from 'lucide-react';
import { useOrderStore, type DiscountType } from '../store/useOrderStore';


interface Props {
  onOrderSuccess: (msg: string) => void;
  onOrderError: (msg: string) => void;
}

const DISCOUNT_OPTIONS: { type: DiscountType; label: string }[] = [
  { type: 'NONE', label: 'Nessuno' },
  { type: 'FREE_DRINKS', label: 'Omaggio Bere' },
  { type: 'FREE_ALL', label: 'Omaggio Totale' },
  { type: 'PERCENTAGE', label: 'Sconto %' },
];

export function CartSidebar({ onOrderSuccess, onOrderError }: Props) {
  const [loading, setLoading] = useState(false);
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

    setLoading(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
            notes: i.notes,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Errore invio ordine');

      store.clearOrder();
      onOrderSuccess(`Ordine #${data.dailyNumber} inviato in stampa!`);
    } catch (err: any) {
      onOrderError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="lg:col-span-5 bg-white rounded-xl shadow-sm p-3 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between border-b pb-2 mb-2">
          <h2 className="font-bold text-base">Riepilogo Comanda</h2>
          {store.items.length > 0 && (
            <button
              onClick={store.clearOrder}
              className="text-xs text-red-600 font-semibold flex items-center gap-1"
            >
              <Trash2 size={14} /> Svuota
            </button>
          )}
        </div>

        {store.items.length === 0 ? (
          <p className="text-slate-400 text-center py-8 text-sm">
            Tocca i piatti a sinistra per aggiungerli
          </p>
        ) : (
          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {store.items.map(({ product, quantity, notes }) => (
              <div key={product.id} className="border rounded-lg p-2 bg-slate-50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">{product.name}</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => store.updateQty(product.id, -1)}
                      className="w-7 h-7 bg-white border rounded font-bold"
                    >
                      -
                    </button>
                    <span className="font-bold w-5 text-center">{quantity}</span>
                    <button
                      onClick={() => store.updateQty(product.id, 1)}
                      className="w-7 h-7 bg-white border rounded font-bold"
                    >
                      +
                    </button>
                    <span className="font-bold text-sm w-16 text-right">
                      € {(Number(product.price) * quantity).toFixed(2)}
                    </span>
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="Note cucina (es. ben cotta, senza cipolla)..."
                  value={notes}
                  onChange={(e) => store.updateNotes(product.id, e.target.value)}
                  className="mt-1.5 w-full text-base sm:text-xs px-2 py-1 bg-white border rounded outline-none focus:border-blue-500"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="border-t pt-3 mt-3 space-y-3">
        <div>
          <span className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1 mb-1.5">
            <Percent size={14} /> Sconti e Omaggi
          </span>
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
    </div>
  );
}
