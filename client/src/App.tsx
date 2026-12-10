import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { io } from 'socket.io-client';
import { AccountMenu } from './components/AccountMenu';
import { flushDraft, startDraftSync, stopDraftSync } from './draftSync';
import { KitchenView } from './components/KitchenView';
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
import { AdminPaymentsView } from './components/AdminPaymentsView';
import { ConfirmationDialog, ErrorDialog, InfoDialog } from './components/MessageDialog';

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
  const [tab, setTab] = useState<'POS' | 'HISTORY' | 'ADMIN_EVENTS' | 'ADMIN_MENU' | 'ADMIN_PRINTERS' | 'ADMIN_USERS' | 'ADMIN_ORDER_MODES' | 'ADMIN_PAYMENTS' | 'ADMIN_STATS'>('POS');
  const [activeEvent, setActiveEvent] = useState<{ id: number; name: string } | null>(null);
  const [managedEvent, setManagedEvent] = useState<{ id: number; name: string } | null>(null);
  const [operatorEventName, setOperatorEventName] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCat, setSelectedCat] = useState<number | null>(null);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const printerStates = useRef(new Map<number, PrinterHealthSnapshot['state']>());
  const [fontScaleBusy, setFontScaleBusy] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [draftLoadError, setDraftLoadError] = useState('');
  const [draftLoadAttempt, setDraftLoadAttempt] = useState(0);
  const [draftRecovery, setDraftRecovery] = useState<{ token: string; userId: number; local: any; server: any; eventId: number } | null>(null);
  const closeAccountMenu = useCallback(() => setAccountMenuOpen(false), []);
  const fontScaleRequest = useRef(false);

  const store = useOrderStore();

  useEffect(() => {
    setSessionReady(false);
    if (!store.isAuthenticated || !store.sessionToken) return;
    const token = store.sessionToken;
    const instance = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (typeof BroadcastChannel === 'undefined') { setSessionReady(true); return; }
    const channel = new BroadcastChannel('sagrasoft-session-tabs');
    let active = true;
    let accepted = false;
    channel.onmessage = (event) => {
      const data = event.data;
      if (!data || data.token !== token || data.instance === instance) return;
      if (data.type === 'probe' && accepted) channel.postMessage({ type: 'occupied', token, instance, target: data.instance });
      if (data.type === 'occupied' && data.target === instance && active && !accepted) {
        active = false;
        useOrderStore.getState().invalidateSession('Questa sessione è già aperta in un’altra scheda. Accedi per aprire una nuova sessione.', false);
      }
    };
    channel.postMessage({ type: 'probe', token, instance });
    const timer = window.setTimeout(() => { if (active) { accepted = true; setSessionReady(true); } }, 300);
    return () => { active = false; window.clearTimeout(timer); channel.close(); };
  }, [store.isAuthenticated, store.sessionToken]);

  useEffect(() => {
    if (!store.isAuthenticated || !store.sessionToken || !sessionReady) return;
    const token = store.sessionToken;
    const socket = io('/session', { auth: { token } });
    let duplicateRetries = 0;
    let retryTimer: number | undefined;
    let draftFlushed = false;
    let takeoverTimer: number | undefined;
    const invalid = (message: string, preserveDraft = true) => {
      const state = useOrderStore.getState();
      if (state.isAuthenticated && state.sessionToken === token) state.invalidateSession(message, preserveDraft);
    };
    socket.on('draft:flush', async (ack: (result: { synced: boolean }) => void) => {
      useOrderStore.getState().setTakeoverPending(true);
      takeoverTimer = window.setTimeout(() => { if (useOrderStore.getState().sessionToken === token) useOrderStore.getState().setTakeoverPending(false); }, 6000);
      draftFlushed = await flushDraft();
      ack({ synced: draftFlushed });
    });
    socket.on('session:replaced', () => invalid('La tua sessione è stata chiusa perché l’utente ha effettuato l’accesso da un’altra postazione.', !draftFlushed));
    socket.on('session:revoked', () => invalid('La tua sessione è stata chiusa dall’amministratore.'));
    const check = () => { void fetch('/api/auth/session', { headers: { Authorization: `Bearer ${token}` } }).catch(() => {}); };
    socket.on('connect', () => { duplicateRetries = 0; check(); if (useOrderStore.getState().userRole === 'OPERATOR') void flushDraft(); });
    socket.on('connect_error', (error) => {
      if (error.message === 'SESSION_INVALID') check();
      if (error.message === 'SESSION_IN_USE') {
        if (++duplicateRetries < 4) retryTimer = window.setTimeout(() => socket.connect(), 1000);
        else {
          const state = useOrderStore.getState();
          if (state.isAuthenticated && state.sessionToken === token) state.invalidateSession('Questa sessione è già aperta in un’altra scheda. Accedi per aprire una nuova sessione.', false);
        }
      }
    });
    const visible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', visible);
    return () => { document.removeEventListener('visibilitychange', visible); window.clearTimeout(retryTimer); window.clearTimeout(takeoverTimer); socket.disconnect(); };
  }, [store.isAuthenticated, store.sessionToken, sessionReady]);

  useEffect(() => {
    setDraftReady(false); setDraftLoadError(''); setDraftRecovery(null);
    if (!store.isAuthenticated || !sessionReady || store.userRole !== 'OPERATOR') return;
    const token = store.sessionToken;
    let active = true;
    let local: any = null;
    try { const saved = sessionStorage.getItem(`sagrasoft-draft-${store.userId}`); if (saved) local = JSON.parse(saved); } catch { /* La bozza condivisa resta disponibile. */ }
    const localId = typeof local?.draftId === 'string' && /^[a-f0-9]{32}$/.test(local.draftId) ? local.draftId : '';
    const query = localId ? `?localDraftId=${encodeURIComponent(localId)}` : '';
    fetch(`/api/me/order-draft${query}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Impossibile caricare la bozza.'); return data; })
      .then((data) => {
        if (!active || useOrderStore.getState().sessionToken !== token) return;
        if (local && data.localConfirmedOrder !== null) {
          sessionStorage.removeItem(`sagrasoft-draft-${store.userId}`);
          setFeedback({ type: 'ok', msg: `La copia locale era già stata confermata come ordine #${data.localConfirmedOrder}; non è stata riproposta.` });
        } else if (local && Number(local.menuEventId) === Number(data.activeEventId) && data.activeEventId !== null) {
          setDraftRecovery({ token, userId: store.userId, local, server: data.draft, eventId: data.activeEventId });
          return;
        } else if (local) {
          setFeedback({ type: 'ok', msg: 'È presente una copia locale non sincronizzata di un’altra sagra. È stata conservata su questa scheda.' });
        }
        if (data.draft) useOrderStore.getState().restoreSharedDraft(data.draft.draft_id, data.draft.event_id, data.draft.data);
        startDraftSync(token);
        setDraftReady(true);
      })
      .catch((error) => { if (active) setDraftLoadError(error instanceof Error ? error.message : 'Impossibile caricare la bozza.'); });
    return () => { active = false; stopDraftSync(); };
  }, [store.isAuthenticated, store.userRole, store.sessionToken, sessionReady, draftLoadAttempt]);

  useEffect(() => {
    if (!store.isAuthenticated || !sessionReady || store.userRole === 'ADMIN') return;
    let active = true;
    fontScaleRequest.current = true;
    setFontScaleBusy(true);
    fetch('/api/me/font-scale', { headers: { Authorization: `Bearer ${store.sessionToken}` } })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Impossibile caricare la dimensione del testo.');
        if (active) useOrderStore.getState().setFontScale(data.fontScale);
      })
      .catch((error) => { if (active) setFeedback({ type: 'err', msg: error.message || 'Impossibile caricare la dimensione del testo.' }); })
      .finally(() => { if (active) { fontScaleRequest.current = false; setFontScaleBusy(false); } });
    return () => { active = false; fontScaleRequest.current = false; };
  }, [store.isAuthenticated, store.userRole, store.sessionToken, sessionReady]);

  const changeFontScale = async (fontScale: number) => {
    if (fontScaleRequest.current || fontScale === store.fontScale) return;
    const previous = store.fontScale;
    fontScaleRequest.current = true;
    setFontScaleBusy(true);
    store.setFontScale(fontScale);
    try {
      const response = await fetch('/api/me/font-scale', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${store.sessionToken}` },
        body: JSON.stringify({ fontScale }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Impossibile salvare la dimensione del testo.');
    } catch (error) {
      if (useOrderStore.getState().sessionToken === store.sessionToken) {
        useOrderStore.getState().setFontScale(previous);
        setFeedback({ type: 'err', msg: error instanceof Error ? error.message : 'Impossibile salvare la dimensione del testo.' });
      }
    } finally { fontScaleRequest.current = false; setFontScaleBusy(false); }
  };

  useEffect(() => {
    if (store.isAuthenticated) setTab(store.userRole === 'ADMIN' ? 'ADMIN_EVENTS' : 'POS');
  }, [store.isAuthenticated, store.userId]);

  useEffect(() => {
    if (!store.isAuthenticated || !sessionReady) {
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
  }, [store.isAuthenticated, store.sessionToken, sessionReady]);

  useEffect(() => {
    if (!store.isAuthenticated || !sessionReady || store.userRole !== 'ADMIN') return;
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
  }, [store.isAuthenticated, store.userRole, store.sessionToken, sessionReady]);

  useEffect(() => {
    if (!store.isAuthenticated || !sessionReady || !draftReady) return;
    if (store.userRole !== 'OPERATOR') return;

    const loadMenu = () => fetch('/api/menu', { headers: { Authorization: `Bearer ${store.sessionToken}` } })
      .then(async (r) => { const data = await r.json(); if (!r.ok) throw new Error(data.error || 'Impossibile caricare il menu della sagra attiva.'); return data; })
      .then((data) => {
        const orderStore = useOrderStore.getState();
        if (orderStore.menuEventId !== null && orderStore.menuEventId !== data.eventId) orderStore.clearOrder();
        else if (orderStore.menuEventId === null && orderStore.items.length > 0) orderStore.clearOrder();
        const unavailable = orderStore.items.some((item) => {
          const current = ((data.products ?? []) as Product[]).find((product) => product.id === item.product.id);
          return !current || (item.variationId !== null && !current.variations.some((variation) => variation.id === item.variationId));
        });
        orderStore.setMenuEventId(data.eventId);
        orderStore.setOrderModes(data.orderModes || []);
        setOperatorEventName(data.eventName ?? '');
        setCategories(data.categories || []);
        setProducts(data.products || []);
        useOrderStore.getState().syncProducts(data.products || []);
        if (unavailable) setFeedback({ type: 'err', msg: 'Alcuni articoli o variazioni della bozza non sono più disponibili nel menu. Controlla il carrello prima di confermare.' });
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
  }, [store.isAuthenticated, store.userRole, store.sessionToken, sessionReady, draftReady]);

  // Se l'operatore non ha effettuato il login, mostra la schermata PIN
  if (!store.isAuthenticated) {
    return <><LoginView />{store.sessionNotice && <InfoDialog title="Sessione terminata" message={store.sessionNotice} onClose={store.clearSessionNotice}/>}</>;
  }

  if (!sessionReady) return <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">Verifica sessione…</div>;

  if (store.userRole === 'OPERATOR' && !draftReady) return <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-900 p-4 text-center text-white">{draftRecovery ? <ConfirmationDialog title="Copia locale non sincronizzata" message="Su questa scheda è presente una copia non sincronizzata. Può essere precedente o diversa dalla bozza sul server. Scegli quale versione usare: la copia scelta sostituirà quella sul server." cancelLabel="Usa bozza server" confirmLabel="Usa copia locale" onCancel={() => {
    if (draftRecovery.server) useOrderStore.getState().restoreSharedDraft(draftRecovery.server.draft_id, draftRecovery.server.event_id, draftRecovery.server.data);
    sessionStorage.removeItem(`sagrasoft-draft-${draftRecovery.userId}`); startDraftSync(draftRecovery.token); setDraftRecovery(null); setDraftReady(true);
  }} onConfirm={() => {
    const id = typeof draftRecovery.local.draftId === 'string' && /^[a-f0-9]{32}$/.test(draftRecovery.local.draftId) ? draftRecovery.local.draftId : useOrderStore.getState().draftId;
    useOrderStore.getState().restoreSharedDraft(id, draftRecovery.eventId, draftRecovery.local);
    const localKey = `sagrasoft-draft-${draftRecovery.userId}`;
    startDraftSync(draftRecovery.token);
    void flushDraft().then((synced) => { if (synced) sessionStorage.removeItem(localKey); });
    setDraftRecovery(null); setDraftReady(true);
  }}/> : draftLoadError ? <><p>{draftLoadError}</p><button type="button" onClick={() => setDraftLoadAttempt((value) => value + 1)} className="rounded-lg bg-blue-700 px-4 py-2 font-bold">Riprova</button></> : 'Caricamento bozza…'}</div>;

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
          <AccountMenu open={accountMenuOpen} onOpen={() => setAccountMenuOpen(true)} onClose={closeAccountMenu} name={store.operatorName} isAdmin onLogout={() => { closeAccountMenu(); store.logoutUser(); }}/>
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
                { id: 'ADMIN_PAYMENTS', label: 'Pagamenti' },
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
            ) : tab === 'ADMIN_PAYMENTS' ? (
              <AdminPaymentsView token={store.sessionToken} eventId={managedEvent?.id ?? null} eventName={managedEvent?.name ?? ''} onAuthExpired={store.logoutUser} />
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
    <div className="operator-text-scale min-h-screen flex flex-col" style={{ '--operator-text-scale': store.fontScale / 100 } as CSSProperties}>
      {store.takeoverPending && <div role="status" className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-4 text-center font-bold text-white">Sincronizzazione della bozza per il cambio postazione…</div>}
      {!store.takeoverPending && store.orderSubmitting && <div role="status" className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 p-4 text-center font-bold text-white">Conferma ordine in corso…</div>}
      <header className="bg-slate-900 text-white px-2 py-1.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 shadow-md">
        <div className="min-w-0 flex-1 pr-1">
          <h1 className="truncate font-bold text-sm sm:text-lg leading-tight">{operatorEventName || 'SAGRASOFT'}</h1>
          <p className="truncate text-xs leading-tight text-slate-400 mt-0.5">
            <span className="hidden sm:inline">SAGRASOFT · </span><span className="hidden sm:inline">Operatore: </span><strong className="text-white">{store.operatorName}</strong>
          </p>
        </div>
        <AccountMenu open={accountMenuOpen} onOpen={() => setAccountMenuOpen(true)} onClose={closeAccountMenu} name={store.operatorName} isAdmin={false} isKitchen={store.userRole === 'KITCHEN'}
          activeTab={tab === 'HISTORY' ? 'HISTORY' : 'POS'}
          onCash={() => { setTab('POS'); closeAccountMenu(); }}
          onHistory={() => { setTab('HISTORY'); closeAccountMenu(); void loadHistory(); }}
          displayMode={store.displayMode} onDisplayMode={(mode) => { store.setDisplayMode(mode); closeAccountMenu(); }}
          kitchenDisplayMode={store.kitchenDisplayMode} onKitchenDisplayMode={(mode) => { store.setKitchenDisplayMode(mode); closeAccountMenu(); }}
          fontScale={store.fontScale} fontScaleBusy={fontScaleBusy} onFontScale={(value) => void changeFontScale(value)}
          onLogout={() => { closeAccountMenu(); setTab('POS'); store.logoutUser(); }}/>
      </header>

      {feedback?.type === 'ok' && <InfoDialog title={feedback.msg.includes('(IP') ? 'Stato stampanti' : 'Informazione'} message={feedback.msg} onClose={() => setFeedback(null)}/>}
      {feedback?.type === 'err' && <ErrorDialog title={feedback.msg.includes('(IP') ? 'Problema stampante' : 'Si è verificato un errore'} message={feedback.msg} onClose={() => setFeedback(null)}/>}

      {store.userRole === 'OPERATOR' && store.draftTransferWarning && <InfoDialog title="Verifica la bozza" message="La postazione precedente non ha confermato la sincronizzazione. È disponibile l’ultima bozza ricevuta dal server; le modifiche successive potrebbero essere rimaste sul dispositivo precedente." onClose={store.clearDraftTransferWarning}/>}
      {store.userRole === 'OPERATOR' && store.draftSyncStatus === 'error' && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900"><span>Bozza non sincronizzata: controlla la connessione. Le ultime modifiche potrebbero non essere disponibili su un altro dispositivo.</span><button type="button" onClick={() => void flushDraft()} className="rounded-lg border border-amber-700 px-3 py-1.5">Riprova</button></div>}
      {store.userRole === 'OPERATOR' && store.draftSyncStatus === 'completed' && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900"><span>Questa bozza è già stata confermata. Controlla lo storico prima di eliminarla.</span><button type="button" onClick={() => store.clearOrder()} className="rounded-lg border border-amber-700 px-3 py-1.5">Svuota bozza</button></div>}

      {store.userRole === 'KITCHEN' ? <KitchenView token={store.sessionToken} displayMode={store.kitchenDisplayMode} onError={showError} onEventName={setOperatorEventName}/> : tab === 'POS' ? (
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
