import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { ShoppingCart, History, LogOut, Monitor, TabletSmartphone } from 'lucide-react';
import { HistoryView } from './components/HistoryView';
import { useOrderStore, type Product } from './store/useOrderStore';
import { PosView, type Category } from './components/PosView';
import { LoginView } from './components/LoginView';
import { AdminProductsView } from './components/AdminProductsView';
import { AdminUsersView } from './components/AdminUsersView';
import { AdminPrintersView } from './components/AdminPrintersView';
import { AdminStatsView } from './components/AdminStatsView';
import { AdminEventsView } from './components/AdminEventsView';
import { AdminOrderModesView } from './components/AdminOrderModesView';
import { ErrorDialog, InfoDialog } from './components/MessageDialog';

type PrinterHealthSnapshot = {
  printerId: number;
  eventId: number;
  name: string;
  ip: string;
  port: number;
  state: 'ONLINE' | 'WARNING' | 'ERROR' | 'UNREACHABLE';
  message: string;
  checkedAt: string;
};

const printerHealthLine = (status: PrinterHealthSnapshot) => `${status.name} (IP ${status.ip}:${status.port}): ${status.message}`;

export default function App() {
  const [tab, setTab] = useState<'POS' | 'HISTORY' | 'ADMIN_EVENTS' | 'ADMIN_MENU' | 'ADMIN_PRINTERS' | 'ADMIN_USERS' | 'ADMIN_ORDER_MODES' | 'ADMIN_STATS'>('POS');
  const [activeEvent, setActiveEvent] = useState<{ id: number; name: string } | null>(null);
  const [managedEvent, setManagedEvent] = useState<{ id: number; name: string } | null>(null);
  const [operatorEventName, setOperatorEventName] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCat, setSelectedCat] = useState<number | null>(null);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const printerStates = useRef(new Map<number, PrinterHealthSnapshot['state']>());

  const store = useOrderStore();

  useEffect(() => {
    if (store.isAuthenticated) setTab(store.userRole === 'ADMIN' ? 'ADMIN_EVENTS' : 'POS');
  }, [store.isAuthenticated, store.userId]);

  useEffect(() => {
    if (!store.isAuthenticated) {
      setFeedback(null);
      printerStates.current.clear();
      return;
    }

    let active = true;
    let initialized = false;
    const queuedUpdates: PrinterHealthSnapshot[] = [];
    const handleUpdate = (status: PrinterHealthSnapshot) => {
      const previous = printerStates.current.get(status.printerId);
      printerStates.current.set(status.printerId, status.state);
      if (status.state === 'ONLINE') {
        if (previous && previous !== 'ONLINE') {
          setFeedback({ type: 'ok', msg: `${status.name} (IP ${status.ip}) è di nuovo raggiungibile.` });
        }
        return;
      }
      setFeedback({
        type: status.state === 'WARNING' ? 'ok' : 'err',
        msg: printerHealthLine(status),
      });
    };

    const socket = io();
    socket.on('printer:status', (status: PrinterHealthSnapshot) => {
      if (!initialized) queuedUpdates.push(status);
      else handleUpdate(status);
    });
    socket.on('sagra:activated', () => printerStates.current.clear());

    fetch('/api/printers/status', { headers: { Authorization: `Bearer ${store.sessionToken}` } })
      .then(async (response) => {
        if (!response.ok) {
          if (response.status === 401) useOrderStore.getState().logoutUser();
          throw new Error('Impossibile leggere lo stato delle stampanti.');
        }
        return await response.json() as PrinterHealthSnapshot[];
      })
      .then((statuses) => {
        if (!active) return;
        for (const status of statuses) printerStates.current.set(status.printerId, status.state);
        const issues = statuses.filter((status) => status.state !== 'ONLINE');
        if (issues.length > 0) {
          setFeedback({
            type: issues.some((status) => status.state !== 'WARNING') ? 'err' : 'ok',
            msg: issues.map(printerHealthLine).join('\n'),
          });
        }
        initialized = true;
        for (const update of queuedUpdates.splice(0)) handleUpdate(update);
      })
      .catch(() => { initialized = true; });

    return () => { active = false; socket.disconnect(); };
  }, [store.isAuthenticated, store.sessionToken]);

  useEffect(() => {
    if (!store.isAuthenticated || store.userRole !== 'ADMIN') return;
    const socket = io();
    socket.on('sagra:activated', (event: { id: number; name: string }) => {
      setActiveEvent({ id: event.id, name: event.name });
      setManagedEvent({ id: event.id, name: event.name });
    });
    fetch('/api/admin/events', { headers: { Authorization: `Bearer ${store.sessionToken}` } })
      .then((r) => r.json()).then((events) => {
        const current = events.find((event: { is_active: boolean }) => event.is_active);
        setActiveEvent(current ? { id: current.id, name: current.name } : null);
        setManagedEvent(current ? { id: current.id, name: current.name } : null);
      }).catch(() => { setActiveEvent(null); setManagedEvent(null); });
    return () => { socket.disconnect(); };
  }, [store.isAuthenticated, store.userRole, store.sessionToken]);

  useEffect(() => {
    if (!store.isAuthenticated) return;
    if (store.userRole === 'ADMIN') return;

    const loadMenu = () => fetch('/api/menu', { headers: { Authorization: `Bearer ${store.sessionToken}` } })
      .then(async (r) => { const data = await r.json(); if (!r.ok) throw new Error(data.error || 'Impossibile caricare il menu della sagra attiva.'); return data; })
      .then((data) => {
        const orderStore = useOrderStore.getState();
        if (orderStore.menuEventId !== null && orderStore.menuEventId !== data.eventId) orderStore.clearOrder();
        else if (orderStore.menuEventId === null && orderStore.items.length > 0) orderStore.clearOrder();
        orderStore.setMenuEventId(data.eventId);
        orderStore.setOrderModes(data.orderModes || []);
        setOperatorEventName(data.eventName ?? '');
        setCategories(data.categories || []);
        setProducts(data.products || []);
        useOrderStore.getState().syncProducts(data.products || []);
        setSelectedCat(data.categories?.[0]?.id ?? null);
      })
      .catch((error) => {
        setFeedback({ type: 'err', msg: error instanceof Error ? error.message : 'Errore di connessione al server della sagra.' });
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
    socket.on('sagra:activated', (event: { name: string }) => {
      useOrderStore.getState().clearOrder();
      setOperatorEventName(event.name);
      setFeedback({ type: 'ok', msg: `È attiva ${event.name}. Il carrello è stato svuotato e il menu aggiornato.` });
      void loadMenu();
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
  }, [store.isAuthenticated, store.userRole, store.sessionToken]);

  // Se l'operatore non ha effettuato il login, mostra la schermata PIN
  if (!store.isAuthenticated) {
    return <LoginView />;
  }

  if (store.userRole === 'ADMIN') {
    return (
      <div className="min-h-screen flex flex-col bg-slate-100">
        {feedback?.type === 'ok' && <InfoDialog title="Stato stampanti" message={feedback.msg} onClose={() => setFeedback(null)}/>}
        {feedback?.type === 'err' && <ErrorDialog title="Problema stampante" message={feedback.msg} onClose={() => setFeedback(null)}/>}
        <header className="bg-slate-900 text-white px-4 py-4 flex items-center justify-between shadow-md">
          <div>
            <h1 className="font-bold text-lg leading-tight">SAGRASOFT · AMMINISTRAZIONE</h1>
            <p className="text-xs text-slate-400">Configurazione · {activeEvent?.name ?? 'Nessuna sagra attiva'} · {store.operatorName}</p>
          </div>
          <button onClick={store.logoutUser} className="px-3.5 py-2 rounded-lg font-semibold flex items-center gap-2 bg-red-600/20 text-red-300 hover:bg-red-600 hover:text-white transition-colors">
            <LogOut size={18} /> Esci
          </button>
        </header>
        <div className="flex-1 flex flex-col md:flex-row">
          <aside className="bg-white border-b md:border-b-0 md:border-r border-slate-200 p-3 md:w-64 md:min-h-full">
            <nav aria-label="Menu amministrazione" className="flex md:flex-col gap-2 overflow-x-auto">
              {[
                { id: 'ADMIN_EVENTS', label: 'Sagre' },
                { id: 'ADMIN_MENU', label: 'Articoli' },
                { id: 'ADMIN_PRINTERS', label: 'Stampanti' },
                { id: 'ADMIN_USERS', label: 'Utenti' },
                { id: 'ADMIN_ORDER_MODES', label: 'Modalità ordine' },
                { id: 'ADMIN_STATS', label: 'Statistiche' },
              ].map((item) => (
                <button key={item.id} onClick={() => setTab(item.id as typeof tab)} className={`shrink-0 rounded-xl px-4 py-3 text-left font-semibold transition-colors ${tab === item.id ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                  {item.label}
                </button>
              ))}
            </nav>
          </aside>
          <section className="flex-1 min-w-0">
            {tab === 'ADMIN_EVENTS' ? <AdminEventsView token={store.sessionToken} activeEventId={activeEvent?.id ?? null} selectedEventId={managedEvent?.id ?? null} onSelectEvent={(event) => setManagedEvent({ id: event.id, name: event.name })} onCreated={(event) => setManagedEvent({ id: event.id, name: event.name })} onActivated={(event) => { setActiveEvent({ id: event.id, name: event.name }); setManagedEvent({ id: event.id, name: event.name }); }} onRenamed={(event) => { if (managedEvent?.id === event.id) setManagedEvent({ id: event.id, name: event.name }); if (activeEvent?.id === event.id) setActiveEvent({ id: event.id, name: event.name }); }} onDeleted={(deletedId, event) => { if (activeEvent?.id === deletedId && event) setActiveEvent({ id: event.id, name: event.name }); if (managedEvent?.id === deletedId) setManagedEvent(event ? { id: event.id, name: event.name } : null); }} onAuthExpired={store.logoutUser} /> : tab === 'ADMIN_MENU' ? <AdminProductsView token={store.sessionToken} eventId={managedEvent?.id ?? null} eventName={managedEvent?.name ?? ''} onAuthExpired={store.logoutUser} /> : tab === 'ADMIN_PRINTERS' ? (
              <AdminPrintersView token={store.sessionToken} eventId={managedEvent?.id ?? null} eventName={managedEvent?.name ?? ''} onAuthExpired={store.logoutUser} />
            ) : tab === 'ADMIN_USERS' ? (
              <AdminUsersView token={store.sessionToken} currentUserId={store.userId} eventId={managedEvent?.id ?? null} eventName={managedEvent?.name ?? ''} onAuthExpired={store.logoutUser} />
            ) : tab === 'ADMIN_ORDER_MODES' ? (
              <AdminOrderModesView token={store.sessionToken} eventId={managedEvent?.id ?? null} eventName={managedEvent?.name ?? ''} onAuthExpired={store.logoutUser} />
            ) : (
              <AdminStatsView token={store.sessionToken} onAuthExpired={store.logoutUser} />
            )}
          </section>
        </div>
      </div>
    );
  }

  const loadHistory = async () => {
    try {
      const res = await fetch('/api/orders/my', { headers: { Authorization: `Bearer ${store.sessionToken}` } });
      const data = await res.json();
      if (!res.ok) { if (res.status === 401) store.logoutUser(); throw new Error(data.error || 'Impossibile caricare lo storico ordini.'); }
      setMyOrders(data);
    } catch {
      setFeedback({ type: 'err', msg: 'Impossibile caricare lo storico ordini.' });
    }
  };

  const reprintOrder = async (orderId: number) => {
    try {
      const response = await fetch(`/api/orders/${orderId}/reprint`, { method: 'POST', headers: { Authorization: `Bearer ${store.sessionToken}` } });
      const data = await response.json();
      if (!response.ok) { if (response.status === 401) store.logoutUser(); throw new Error(data.error || 'Ristampa non riuscita.'); }
      showSuccess(data.message || 'Comanda inviata alle stampanti di reparto.');
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Ristampa non riuscita.');
    }
  };

  const showSuccess = (msg: string) => {
    setFeedback({ type: 'ok', msg });
  };

  const showError = (msg: string) => {
    setFeedback({ type: 'err', msg });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-slate-900 text-white px-2 py-1.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 shadow-md">
        <div className="min-w-0 flex-1 pr-1">
          <h1 className="truncate font-bold text-sm sm:text-lg leading-tight">{operatorEventName || 'SAGRASOFT'}</h1>
          <p className="truncate text-[11px] sm:text-xs leading-tight text-slate-400 mt-0.5">
            <span className="hidden sm:inline">SAGRASOFT · </span><span className="hidden sm:inline">Operatore: </span><strong className="text-white">{store.operatorName}</strong>
          </p>
        </div>
        <div className="flex shrink-0 gap-1 sm:gap-2">
          <button
            onClick={() => setTab('POS')}
            aria-label="Cassa"
            title="Cassa"
            className={`h-9 w-9 sm:h-auto sm:w-auto sm:px-3.5 sm:py-2 justify-center rounded-lg font-semibold flex items-center gap-2 ${
              tab === 'POS' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <ShoppingCart size={18} /><span className="hidden sm:inline">Cassa</span>
          </button>
          <button
            onClick={() => {
              setTab('HISTORY');
              loadHistory();
            }}
            aria-label="I miei ordini"
            title="I miei ordini"
            className={`h-9 w-9 sm:h-auto sm:w-auto sm:px-3.5 sm:py-2 justify-center rounded-lg font-semibold flex items-center gap-2 ${
              tab === 'HISTORY' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <History size={18} /><span className="hidden sm:inline">I Miei Ordini</span>
          </button>
          <button
            onClick={() => store.setDisplayMode(store.displayMode === 'PC' ? 'MOBILE' : 'PC')}
            className="h-9 w-9 sm:h-auto sm:w-auto sm:px-3 sm:py-2 justify-center rounded-lg font-semibold flex items-center gap-2 bg-slate-800 text-slate-300 hover:bg-slate-700"
            title={store.displayMode === 'PC' ? 'Passa alla visualizzazione tablet/smartphone' : 'Passa alla visualizzazione PC'}
            aria-label={store.displayMode === 'PC' ? 'Passa alla visualizzazione tablet o smartphone' : 'Passa alla visualizzazione PC'}
          >
            {store.displayMode === 'PC' ? <TabletSmartphone size={18} /> : <Monitor size={18} />}
            <span className="hidden xl:inline">Vista {store.displayMode === 'PC' ? 'tablet' : 'PC'}</span>
          </button>
          <button
            onClick={() => {
              setTab('POS');
              store.logoutUser();
            }}
            className="h-9 w-9 sm:h-auto sm:w-auto sm:px-3.5 sm:py-2 justify-center rounded-lg font-semibold flex items-center gap-2 bg-red-600/20 text-red-300 hover:bg-red-600 hover:text-white transition-colors"
            title="Cambia Operatore"
            aria-label="Esci e cambia operatore"
          >
            <LogOut size={18} /><span className="hidden sm:inline">Esci</span>
          </button>
        </div>
      </header>

      {feedback?.type === 'ok' && <InfoDialog title={feedback.msg.includes('(IP') ? 'Stato stampanti' : 'Informazione'} message={feedback.msg} onClose={() => setFeedback(null)}/>}
      {feedback?.type === 'err' && <ErrorDialog title={feedback.msg.includes('(IP') ? 'Problema stampante' : 'Si è verificato un errore'} message={feedback.msg} onClose={() => setFeedback(null)}/>}

      {tab === 'POS' ? (
        <PosView
          categories={categories}
          products={products}
          selectedCat={selectedCat}
          onSelectCat={setSelectedCat}
          onOrderSuccess={showSuccess}
          onOrderError={showError}
          displayMode={store.displayMode}
        />
      ) : tab === 'HISTORY' ? (
        <HistoryView orders={myOrders} onReprint={reprintOrder} />
      ) : null}
    </div>
  );
}
