import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { ShoppingCart, History, CheckCircle2, AlertCircle, LogOut } from 'lucide-react';
import { HistoryView } from './components/HistoryView';
import { useOrderStore, type Product } from './store/useOrderStore';
import { PosView, type Category } from './components/PosView';
import { LoginView } from './components/LoginView';

export default function App() {
  const [tab, setTab] = useState<'POS' | 'HISTORY'>('POS');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCat, setSelectedCat] = useState<number | null>(null);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const store = useOrderStore();

  useEffect(() => {
    if (!store.isAuthenticated) return;

    fetch('/api/menu')
      .then((r) => r.json())
      .then((data) => {
        setCategories(data.categories || []);
        setProducts(data.products || []);
        if (data.categories && data.categories.length > 0) {
          setSelectedCat(data.categories[0].id);
        }
      })
      .catch(() => {
        setFeedback({ type: 'err', msg: 'Errore di connessione al server della sagra.' });
      });

    const socket = io();
    socket.on('stock:updated', (updates: { productId: number; stockQty: number }[]) => {
      setProducts((prev) =>
        prev.map((p) => {
          const found = updates.find((u) => u.productId === p.id);
          return found ? { ...p, stock_qty: found.stockQty } : p;
        })
      );
    });

    socket.on('print:failed', (data: { dailyNumber: number; error: string }) => {
      setFeedback({
        type: 'err',
        msg: `Attenzione: stampa fallita per ordine #${data.dailyNumber} (${data.error})`,
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [store.isAuthenticated]);

  // Se l'operatore non ha effettuato il login, mostra la schermata PIN
  if (!store.isAuthenticated) {
    return <LoginView />;
  }

  const loadHistory = async () => {
    try {
      const res = await fetch(`/api/orders/my?userId=${store.userId}`);
      if (res.ok) setMyOrders(await res.json());
    } catch {
      setFeedback({ type: 'err', msg: 'Impossibile caricare lo storico ordini.' });
    }
  };

  const showSuccess = (msg: string) => {
    setFeedback({ type: 'ok', msg });
    setTimeout(() => setFeedback(null), 4000);
  };

  const showError = (msg: string) => {
    setFeedback({ type: 'err', msg });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between shadow-md">
        <div>
          <h1 className="font-bold text-lg leading-tight">SAGRA POS</h1>
          <p className="text-xs text-slate-400">
            Operatore: <strong className="text-white">{store.operatorName}</strong>
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setTab('POS')}
            className={`px-3.5 py-2 rounded-lg font-semibold flex items-center gap-2 ${
              tab === 'POS' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <ShoppingCart size={18} /> Cassa
          </button>
          <button
            onClick={() => {
              setTab('HISTORY');
              loadHistory();
            }}
            className={`px-3.5 py-2 rounded-lg font-semibold flex items-center gap-2 ${
              tab === 'HISTORY' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <History size={18} /> I Miei Ordini
          </button>
          <button
            onClick={() => {
              setTab('POS');
              store.logoutUser();
            }}
            className="px-3.5 py-2 rounded-lg font-semibold flex items-center gap-2 bg-red-600/20 text-red-300 hover:bg-red-600 hover:text-white transition-colors"
            title="Cambia Operatore"
          >
            <LogOut size={18} /> Esci
          </button>
        </div>
      </header>

      {feedback && (
        <div
          className={`px-4 py-3 font-semibold flex items-center gap-2 ${
            feedback.type === 'ok' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {tab === 'POS' ? (
        <PosView
          categories={categories}
          products={products}
          selectedCat={selectedCat}
          onSelectCat={setSelectedCat}
          onOrderSuccess={showSuccess}
          onOrderError={showError}
        />
      ) : (
        <HistoryView orders={myOrders} />
      )}
    </div>
  );
}