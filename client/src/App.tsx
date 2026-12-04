import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { ShoppingCart, History, CheckCircle2, AlertCircle, LogOut } from 'lucide-react';
import { HistoryView } from './components/HistoryView';
import { useOrderStore, type Product } from './store/useOrderStore';
import { PosView, type Category } from './components/PosView';
import { LoginView } from './components/LoginView';
import { AdminProductsView } from './components/AdminProductsView';
import { AdminUsersView } from './components/AdminUsersView';
import { AdminPrintersView } from './components/AdminPrintersView';

export default function App() {
  const [tab, setTab] = useState<'POS' | 'HISTORY' | 'ADMIN_MENU' | 'ADMIN_PRINTERS' | 'ADMIN_USERS' | 'ADMIN_STATS'>('POS');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCat, setSelectedCat] = useState<number | null>(null);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const store = useOrderStore();

  useEffect(() => {
    if (store.isAuthenticated) setTab(store.userRole === 'ADMIN' ? 'ADMIN_MENU' : 'POS');
  }, [store.isAuthenticated, store.userId]);

  useEffect(() => {
    if (!store.isAuthenticated) return;
    if (store.userRole === 'ADMIN') return;

    const loadMenu = () => fetch('/api/menu')
      .then((r) => r.json())
      .then((data) => {
        setCategories(data.categories || []);
        setProducts(data.products || []);
        useOrderStore.getState().syncProducts(data.products || []);
        if (data.categories && data.categories.length > 0) {
          setSelectedCat(data.categories[0].id);
        }
      })
      .catch(() => {
        setFeedback({ type: 'err', msg: 'Errore di connessione al server della sagra.' });
      });
    void loadMenu();

    const socket = io();
    socket.on('stock:updated', (updates: { productId: number; stockQty: number }[]) => {
      setProducts((prev) =>
        prev.map((p) => {
          const found = updates.find((u) => u.productId === p.id);
          return found ? { ...p, stock_qty: found.stockQty } : p;
        })
      );
    });
    socket.on('menu:updated', loadMenu);

    socket.on('print:failed', (data: { dailyNumber: number; error: string }) => {
      setFeedback({
        type: 'err',
        msg: `Attenzione: stampa fallita per ordine #${data.dailyNumber} (${data.error})`,
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [store.isAuthenticated, store.userRole]);

  // Se l'operatore non ha effettuato il login, mostra la schermata PIN
  if (!store.isAuthenticated) {
    return <LoginView />;
  }

  if (store.userRole === 'ADMIN') {
    return (
      <div className="min-h-screen flex flex-col bg-slate-100">
        <header className="bg-slate-900 text-white px-4 py-4 flex items-center justify-between shadow-md">
          <div>
            <h1 className="font-bold text-lg leading-tight">SAGRA POS · AMMINISTRAZIONE</h1>
            <p className="text-xs text-slate-400">Configurazione · {store.operatorName}</p>
          </div>
          <button onClick={store.logoutUser} className="px-3.5 py-2 rounded-lg font-semibold flex items-center gap-2 bg-red-600/20 text-red-300 hover:bg-red-600 hover:text-white transition-colors">
            <LogOut size={18} /> Esci
          </button>
        </header>
        <div className="flex-1 flex flex-col md:flex-row">
          <aside className="bg-white border-b md:border-b-0 md:border-r border-slate-200 p-3 md:w-64 md:min-h-full">
            <nav aria-label="Menu amministrazione" className="flex md:flex-col gap-2 overflow-x-auto">
              {[
                { id: 'ADMIN_MENU', label: 'Articoli' },
                { id: 'ADMIN_PRINTERS', label: 'Stampanti' },
                { id: 'ADMIN_USERS', label: 'Utenti' },
                { id: 'ADMIN_STATS', label: 'Statistiche' },
              ].map((item) => (
                <button key={item.id} onClick={() => setTab(item.id as typeof tab)} className={`shrink-0 rounded-xl px-4 py-3 text-left font-semibold transition-colors ${tab === item.id ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                  {item.label}
                </button>
              ))}
            </nav>
          </aside>
          <section className="flex-1 min-w-0">
            {tab === 'ADMIN_MENU' ? <AdminProductsView token={store.sessionToken} onAuthExpired={store.logoutUser} /> : tab === 'ADMIN_PRINTERS' ? (
              <AdminPrintersView token={store.sessionToken} onAuthExpired={store.logoutUser} />
            ) : tab === 'ADMIN_USERS' ? (
              <AdminUsersView token={store.sessionToken} currentUserId={store.userId} onAuthExpired={store.logoutUser} />
            ) : (
              <main className="p-6 md:p-10 max-w-3xl">
                <h2 className="text-2xl font-extrabold text-slate-900">
                  Statistiche
                </h2>
                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
                  <p className="font-bold">Sezione in sviluppo</p>
                  <p className="mt-1 text-sm">Questa funzione non è ancora disponibile. La gestione degli articoli è già attiva dal menu amministrazione.</p>
                </div>
              </main>
            )}
          </section>
        </div>
      </div>
    );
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
      ) : tab === 'HISTORY' ? (
        <HistoryView orders={myOrders} />
      ) : null}
    </div>
  );
}
