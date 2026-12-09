import { useOrderStore } from './store/useOrderStore';

let token = '';
let unsubscribe: (() => void) | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<boolean> | undefined;
let lastSaved = '';
let lastObserved = '';

function snapshot() {
  const state = useOrderStore.getState();
  if (!state.isAuthenticated || state.userRole !== 'OPERATOR' || state.sessionToken !== token || !state.menuEventId) return null;
  return {
    eventId: state.menuEventId, draftId: state.draftId,
    data: { tableNumber: state.tableNumber, customerName: state.customerName, covers: state.covers, pickupCode: state.pickupCode,
      selectedOrderModeId: state.selectedOrderModeId, items: state.items, discountType: state.discountType,
      discountPercentage: state.discountPercentage, discountReason: state.discountReason, paymentMethod: state.paymentMethod },
  };
}

export function startDraftSync(sessionToken: string) {
  stopDraftSync();
  token = sessionToken;
  lastSaved = '';
  lastObserved = '';
  const schedule = () => {
    const data = snapshot();
    if (!data) return;
    const serialized = JSON.stringify(data);
    if (serialized === lastObserved) return;
    lastObserved = serialized;
    if (serialized === lastSaved) return;
    if (useOrderStore.getState().draftSyncStatus !== 'saving') useOrderStore.getState().setDraftSyncStatus('saving');
    clearTimeout(timer);
    timer = setTimeout(() => { void flushDraft(); }, 300);
  };
  unsubscribe = useOrderStore.subscribe(schedule);
  schedule();
}

export function stopDraftSync() {
  unsubscribe?.(); unsubscribe = undefined;
  clearTimeout(timer); timer = undefined;
  token = '';
  lastSaved = '';
  lastObserved = '';
}

export async function flushDraft(): Promise<boolean> {
  clearTimeout(timer); timer = undefined;
  if (running) return running;
  const sessionToken = token;
  const execute = async () => {
    while (sessionToken && token === sessionToken) {
      const current = snapshot();
      if (!current) return false;
      const serialized = JSON.stringify(current);
      if (serialized === lastSaved) return true;
      useOrderStore.getState().setDraftSyncStatus('saving');
      try {
        const response = await fetch('/api/me/order-draft', { method: 'PUT', headers: { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json' }, body: serialized });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          if (error.code === 'DRAFT_COMPLETED') {
            if (token === sessionToken) useOrderStore.getState().setDraftSyncStatus('completed');
            return false;
          }
          throw new Error('Salvataggio bozza non riuscito');
        }
        if (token !== sessionToken) return false;
        lastSaved = serialized;
        useOrderStore.getState().setDraftSyncStatus('saved');
      } catch {
        if (token === sessionToken) useOrderStore.getState().setDraftSyncStatus('error');
        return false;
      }
    }
    return false;
  };
  const promise = execute();
  running = promise;
  try { return await promise; } finally { if (running === promise) running = undefined; }
}
