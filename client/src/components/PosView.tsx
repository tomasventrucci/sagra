import { useState } from 'react';
import { Info, ShoppingCart } from 'lucide-react';
import { useOrderStore, type DisplayMode, type Product } from '../store/useOrderStore';
import { TableHeader } from './TableHeader';
import { CartSidebar } from './CartSidebar';
import { InfoDialog } from './MessageDialog';

export interface Category {
  id: number;
  name: string;
  color_hex: string;
  is_beverage: boolean;
}

interface Props {
  categories: Category[];
  products: Product[];
  selectedCat: number | null;
  onSelectCat: (id: number) => void;
  onOrderSuccess: (msg: string) => void;
  onOrderError: (msg: string) => void;
  displayMode: DisplayMode;
}

export function PosView({
  categories,
  products,
  selectedCat,
  onSelectCat,
  onOrderSuccess,
  onOrderError,
  displayMode,
}: Props) {
  const [cartOpen, setCartOpen] = useState(false);
  const [productForVariation, setProductForVariation] = useState<Product | null>(null);
  const [productInfo, setProductInfo] = useState<Product | null>(null);
  const store = useOrderStore();
  const filteredProducts = products.filter((p) => p.category_id === selectedCat);
  const cartCount = store.items.reduce((total, item) => total + item.quantity, 0);
  const cartTotal = store.getTotals().net;
  const mobileLayout = displayMode === 'MOBILE';

  return (
    <main className={mobileLayout ? 'flex-1 flex flex-col gap-3 p-3 pb-24' : 'flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-3'}>
      <div className={mobileLayout ? 'flex flex-col gap-3 w-full' : 'lg:col-span-7 flex flex-col gap-3'}>
        <TableHeader />

        <div className="flex gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => onSelectCat(cat.id)}
              style={{
                backgroundColor: selectedCat === cat.id ? cat.color_hex : '#ffffff',
                color: selectedCat === cat.id ? '#ffffff' : '#1e293b',
              }}
                className={`px-4 py-3 rounded-xl font-bold shadow-sm whitespace-nowrap transition-transform active:scale-95 ${mobileLayout ? 'min-h-12' : ''}`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className={`grid grid-cols-2 gap-2.5 ${mobileLayout ? 'sm:grid-cols-3 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
          {filteredProducts.map((prod) => {
            const isSoldOut = prod.track_stock && prod.stock_qty <= 0;
            return (
              <div key={prod.id} className="relative">
              <button
                disabled={isSoldOut}
                onClick={() => prod.variation_required ? setProductForVariation(prod) : store.addItem(prod)}
                className={`w-full h-full p-3 rounded-xl shadow-sm text-left flex flex-col justify-between ${prod.description?.trim() ? 'pr-12' : ''} ${mobileLayout ? 'min-h-[116px]' : 'min-h-[96px]'} border-2 transition-transform active:scale-95 ${
                  isSoldOut
                    ? 'bg-slate-200 border-slate-300 opacity-50 cursor-not-allowed'
                    : 'bg-white border-transparent hover:border-blue-500'
                }`}
              >
                <span className="font-bold text-slate-800 leading-snug">{prod.name}</span>
                <div className="flex items-center justify-between mt-2">
                  <span className="font-extrabold text-blue-700">
                    € {Number(prod.price).toFixed(2)}
                  </span>
                  {prod.track_stock && (
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                        prod.stock_qty <= 10
                          ? 'bg-red-100 text-red-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isSoldOut ? 'ESAURITO' : `Rimasti: ${prod.stock_qty}`}
                    </span>
                  )}
                </div>
              </button>
              {prod.description?.trim() && <button type="button" aria-label={`Informazioni su ${prod.name}`} onClick={() => setProductInfo(prod)} className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full text-blue-700 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500"><Info size={20}/></button>}
              </div>
            );
          })}
        </div>
      </div>

      {productInfo && <InfoDialog title={productInfo.name} message={productInfo.description} messageClassName="text-lg" onClose={() => setProductInfo(null)}/>}
      {productForVariation && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setProductForVariation(null)}>
        <section role="dialog" aria-modal="true" aria-labelledby="required-variation-title" onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
          <h2 id="required-variation-title" className="text-xl font-extrabold">Scegli una variazione</h2>
          <p className="mt-1 text-slate-600">{productForVariation.name} · seleziona una variante per aggiungere l’articolo.</p>
          <div className="mt-4 grid gap-2">{productForVariation.variations.map((variation) => <button key={variation.id} type="button" onClick={() => { store.addItem(productForVariation, variation.id, variation.name); setProductForVariation(null); }} className="min-h-12 rounded-xl border border-slate-300 px-4 py-3 text-left font-bold hover:border-blue-500 hover:bg-blue-50">{variation.name}{Number(variation.price_delta) > 0 ? ` (+€ ${Number(variation.price_delta).toFixed(2)})` : ''}</button>)}</div>
          <button type="button" onClick={() => setProductForVariation(null)} className="mt-4 w-full rounded-xl bg-slate-100 px-4 py-3 font-semibold text-slate-700">Annulla</button>
        </section>
      </div>}

      {!mobileLayout && <CartSidebar onOrderSuccess={onOrderSuccess} onOrderError={onOrderError} />}
      {mobileLayout && <>
        <button type="button" onClick={() => setCartOpen(true)} className="fixed inset-x-3 bottom-3 z-30 flex min-h-14 items-center justify-between rounded-2xl bg-slate-900 px-4 text-white shadow-xl" aria-label={`Apri carrello, ${cartCount} articoli, totale ${cartTotal.toFixed(2)} euro`}>
          <span className="flex items-center gap-2 font-bold"><ShoppingCart size={20}/> Carrello · {cartCount} {cartCount === 1 ? 'articolo' : 'articoli'}</span><span className="text-lg font-extrabold">€ {cartTotal.toFixed(2)}</span>
        </button>
        <CartSidebar mobileLayout isOpen={cartOpen} onClose={() => setCartOpen(false)} onOrderSuccess={onOrderSuccess} onOrderError={onOrderError} />
      </>}
    </main>
  );
}
