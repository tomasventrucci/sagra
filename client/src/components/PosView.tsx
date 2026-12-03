import { useOrderStore, type Product } from '../store/useOrderStore';
import { TableHeader } from './TableHeader';
import { CartSidebar } from './CartSidebar';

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
}

export function PosView({
  categories,
  products,
  selectedCat,
  onSelectCat,
  onOrderSuccess,
  onOrderError,
}: Props) {
  const store = useOrderStore();
  const filteredProducts = products.filter((p) => p.category_id === selectedCat);

  return (
    <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-3">
      <div className="lg:col-span-7 flex flex-col gap-3">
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
              className="px-4 py-3 rounded-xl font-bold shadow-sm whitespace-nowrap transition-transform active:scale-95"
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {filteredProducts.map((prod) => {
            const isSoldOut = prod.track_stock && prod.stock_qty <= 0;
            return (
              <button
                key={prod.id}
                disabled={isSoldOut}
                onClick={() => store.addItem(prod)}
                className={`p-3 rounded-xl shadow-sm text-left flex flex-col justify-between min-h-[96px] border-2 transition-transform active:scale-95 ${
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
            );
          })}
        </div>
      </div>

      <CartSidebar onOrderSuccess={onOrderSuccess} onOrderError={onOrderError} />
    </main>
  );
}
