import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type UserRole = 'ADMIN' | 'OPERATOR' | 'KITCHEN';
export type DiscountType = 'NONE' | 'FREE_DRINKS' | 'FREE_ALL' | 'PERCENTAGE';
export type DisplayMode = 'PC' | 'MOBILE';
export type KitchenDisplayMode = 'ALL' | 'CATEGORIES' | 'TABS';

const initialDisplayMode = (): DisplayMode => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches ? 'MOBILE' : 'PC';
const newDraftId = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export interface Product {
  id: number;
  category_id: number;
  name: string;
  description: string;
  price: number;
  track_stock: boolean;
  stock_qty: number;
  variation_required: boolean;
  is_beverage: boolean;
  variations: ProductVariation[];
}

export interface ProductVariation { id: number; name: string; has_price: boolean; price_delta: number; }
export interface OrderMode {
  id: number;
  name: string;
  requires_table: boolean;
  requires_customer: boolean;
  requires_covers: boolean;
  requires_pager: boolean;
  sort_order: number;
  is_default: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
  variationId: number | null;
  variationName: string;
}

interface OrderState {
  isAuthenticated: boolean;
  userId: number;
  operatorName: string;
  userRole: UserRole;
  cashChangeEnabled: boolean;
  sessionToken: string;
  menuEventId: number | null;
  displayMode: DisplayMode;
  kitchenDisplayMode: KitchenDisplayMode;
  fontScale: number;
  sessionNotice: string;
  draftId: string;
  draftSyncStatus: 'saved' | 'saving' | 'error' | 'completed';
  draftTransferWarning: boolean;
  takeoverPending: boolean;
  orderSubmitting: boolean;
  orderModes: OrderMode[];
  selectedOrderModeId: number | null;
  tableNumber: string;
  customerName: string;
  covers: number;
  pickupCode: string;
  discountType: DiscountType;
  discountPercentage: number;
  discountReason: string;
  paymentMethod: 'CASH' | 'POS' | 'SATISPAY';
  items: CartItem[];

  loginUser: (id: number, name: string, role: UserRole, token: string, cashChangeEnabled: boolean, fontScale: number, draftTransferWarning?: boolean) => void;
  logoutUser: () => void;
  invalidateSession: (message: string, preserveDraft?: boolean) => void;
  clearSessionNotice: () => void;
  setDraftSyncStatus: (status: 'saved' | 'saving' | 'error' | 'completed') => void;
  setTakeoverPending: (pending: boolean) => void;
  setOrderSubmitting: (submitting: boolean) => void;
  restoreSharedDraft: (draftId: string, eventId: number, data: Partial<OrderState>) => void;
  clearDraftTransferWarning: () => void;
  setFontScale: (fontScale: number) => void;

  setTableInfo: (tableNumber: string, customerName: string, covers: number) => void;
  setOrderModes: (modes: OrderMode[]) => void;
  setSelectedOrderMode: (id: number) => void;
  setPickupCode: (code: string) => void;
  setDiscount: (type: DiscountType, percentage?: number, reason?: string) => void;
  setPaymentMethod: (method: 'CASH' | 'POS' | 'SATISPAY') => void;
  addItem: (product: Product, variationId?: number | null, variationName?: string) => void;
  updateQty: (productId: number, variationId: number | null, delta: number) => void;
  moveOneToVariation: (productId: number, fromId: number | null, toId: number | null, toName: string) => void;
  moveAllToVariation: (productId: number, fromId: number | null, toId: number | null, toName: string) => void;
  clearOrder: () => void;
  getTotals: () => { gross: number; discount: number; net: number };
  syncProducts: (products: Product[]) => void;
  setMenuEventId: (eventId: number) => void;
  setDisplayMode: (mode: DisplayMode) => void;
  setKitchenDisplayMode: (mode: KitchenDisplayMode) => void;
}

export const useOrderStore = create<OrderState>()(
  persist(
    (set, get) => ({
      userId: 0,
      operatorName: '',
      tableNumber: '',
      customerName: '',
      covers: 0,
      pickupCode: '',
      orderModes: [],
      selectedOrderModeId: null,
      discountType: 'NONE',
      discountPercentage: 0,
      discountReason: '',
      paymentMethod: 'CASH',
      items: [],
      isAuthenticated: false,
      userRole: 'OPERATOR',
      cashChangeEnabled: false,
      sessionToken: '',
      menuEventId: null,
      displayMode: initialDisplayMode(),
      kitchenDisplayMode: 'ALL',
      fontScale: 100,
      sessionNotice: '',
      draftId: newDraftId(),
      draftSyncStatus: 'saved',
      draftTransferWarning: false,
      takeoverPending: false,
      orderSubmitting: false,

      loginUser: (userId, operatorName, userRole, sessionToken, cashChangeEnabled, fontScale, draftTransferWarning = false) => {
        set({
          isAuthenticated: true,
          userId,
          operatorName,
          userRole,
          cashChangeEnabled,
          sessionToken,
          fontScale,
          sessionNotice: '',
          draftTransferWarning,
          takeoverPending: false,
          orderSubmitting: false,
        });
      },

      logoutUser: async () => {
        const token = get().sessionToken;
        if (!token && !get().isAuthenticated) return;
        if (token) {
          try { await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(3000) }); } catch { /* Se il server non risponde, l'uscita locale resta possibile. */ }
        }
        if (get().sessionToken !== token) return;
        set({
          isAuthenticated: false,
          userId: 0,
          operatorName: '',
          userRole: 'OPERATOR',
          cashChangeEnabled: false,
          sessionToken: '',
          sessionNotice: '',
          draftId: newDraftId(),
          draftSyncStatus: 'saved',
          draftTransferWarning: false,
          takeoverPending: false,
          orderSubmitting: false,
          fontScale: 100,
          tableNumber: '',
          customerName: '',
          covers: 0,
          pickupCode: '',
          orderModes: [],
          selectedOrderModeId: null,
          discountType: 'NONE',
          discountPercentage: 0,
          discountReason: '',
          paymentMethod: 'CASH',
          items: [],
        });
      },

      invalidateSession: (message, preserveDraft = true) => {
        const state = get();
        const hasDraft = preserveDraft && (state.items.length > 0 || Boolean(state.tableNumber || state.customerName || state.pickupCode));
        let draftSaved = false;
        if (state.userId && hasDraft) {
          try {
            sessionStorage.setItem(`sagrasoft-draft-${state.userId}`, JSON.stringify({
              tableNumber: state.tableNumber, customerName: state.customerName, covers: state.covers, pickupCode: state.pickupCode,
              selectedOrderModeId: state.selectedOrderModeId, menuEventId: state.menuEventId, draftId: state.draftId, items: state.items,
              discountType: state.discountType, discountPercentage: state.discountPercentage, discountReason: state.discountReason, paymentMethod: state.paymentMethod,
            }));
            draftSaved = true;
          } catch { /* La notifica non deve impedire la disconnessione. */ }
        }
        set({ isAuthenticated: false, userId: 0, operatorName: '', userRole: 'OPERATOR', cashChangeEnabled: false,
          sessionToken: '', fontScale: 100, draftId: newDraftId(), takeoverPending: false, orderSubmitting: false, draftTransferWarning: false, sessionNotice: message + (draftSaved ? ' Una copia locale della bozza è conservata su questa scheda; il nuovo dispositivo riceverà la versione sincronizzata sul server.' : hasDraft ? ' Non è stato possibile conservare una copia locale della bozza su questo dispositivo.' : ''),
          tableNumber: '', customerName: '', covers: 0, pickupCode: '', orderModes: [], selectedOrderModeId: null,
          menuEventId: null, discountType: 'NONE', discountPercentage: 0, discountReason: '', paymentMethod: 'CASH', items: [] });
      },
      clearSessionNotice: () => set({ sessionNotice: '' }),
      setDraftSyncStatus: (draftSyncStatus) => set({ draftSyncStatus }),
      setTakeoverPending: (takeoverPending) => set({ takeoverPending }),
      setOrderSubmitting: (orderSubmitting) => set({ orderSubmitting }),
      clearDraftTransferWarning: () => set({ draftTransferWarning: false }),
      restoreSharedDraft: (draftId, menuEventId, data) => set({
        draftId, menuEventId, tableNumber: data.tableNumber ?? '', customerName: data.customerName ?? '', covers: data.covers ?? 0,
        pickupCode: data.pickupCode ?? '', selectedOrderModeId: data.selectedOrderModeId ?? null,
        discountType: data.discountType ?? 'NONE', discountPercentage: data.discountPercentage ?? 0, discountReason: data.discountReason ?? '',
        paymentMethod: data.paymentMethod ?? 'CASH', items: Array.isArray(data.items) ? data.items : [],
      }),


      setFontScale: (fontScale) => set({ fontScale }),

      setTableInfo: (tableNumber, customerName, covers) =>
        set({ tableNumber, customerName, covers: Math.max(0, Math.trunc(covers)) }),

      setOrderModes: (orderModes) => set((state) => {
        const selected = orderModes.find((mode) => mode.id === state.selectedOrderModeId);
        const defaultMode = orderModes.find((mode) => mode.is_default) ?? orderModes[0];
        return { orderModes, selectedOrderModeId: selected?.id ?? defaultMode?.id ?? null };
      }),

      setSelectedOrderMode: (selectedOrderModeId) => set((state) => state.selectedOrderModeId === selectedOrderModeId ? state : ({ selectedOrderModeId, tableNumber: '', customerName: '', covers: 0, pickupCode: '' })),

      setPickupCode: (pickupCode) => set({ pickupCode: pickupCode.replace(/\D/g, '').slice(0, 12) }),

      setDiscount: (discountType, discountPercentage = 0, discountReason = '') =>
        set({ discountType, discountPercentage, discountReason }),

      setPaymentMethod: (paymentMethod) => set({ paymentMethod }),

      addItem: (product, variationId = null, variationName = '') =>
        set((state) => {
          if (product.variation_required && variationId === null) return state;
          const totalQty = state.items.filter((i) => i.product.id === product.id).reduce((sum, i) => sum + i.quantity, 0);
          if (product.track_stock && totalQty >= product.stock_qty) return state;
          const existing = state.items.find((i) => i.product.id === product.id && i.variationId === variationId);
          if (existing) {
            return {
              items: state.items.map((i) =>
                i === existing ? { ...i, product, quantity: i.quantity + 1 } : i
              ),
            };
          }
          if (product.track_stock && product.stock_qty <= 0) return state;
          return { items: [...state.items, { product, quantity: 1, variationId, variationName }] };
        }),

      updateQty: (productId, variationId, delta) =>
        set((state) => {
          const index = state.items.findIndex((i) => i.product.id === productId && i.variationId === variationId);
          if (index < 0) return state;
          const item = state.items[index];
          const totalQty = state.items.filter((i) => i.product.id === productId).reduce((sum, i) => sum + i.quantity, 0);
          if (delta > 0 && item.product.track_stock && totalQty >= item.product.stock_qty) return state;
          const nextQty = item.quantity + delta;
          const items = state.items.map((entry, entryIndex) => entryIndex === index ? { ...entry, quantity: nextQty } : entry).filter((entry) => entry.quantity > 0);
          return { items };
        }),

      moveOneToVariation: (productId, fromId, toId, toName) =>
        set((state) => {
          if (fromId === toId) return state;
          const sourceIndex = state.items.findIndex((i) => i.product.id === productId && i.variationId === fromId);
          if (sourceIndex < 0) return state;
          const source = state.items[sourceIndex];
          const targetIndex = state.items.findIndex((i) => i.product.id === productId && i.variationId === toId);
          const items = state.items.map((item, index) => {
            if (index === sourceIndex) return { ...item, quantity: item.quantity - 1 };
            if (index === targetIndex) return { ...item, quantity: item.quantity + 1 };
            return item;
          }).filter((item) => item.quantity > 0);
          if (targetIndex < 0) items.splice(sourceIndex + 1, 0, { ...source, quantity: 1, variationId: toId, variationName: toName });
          return { items };
        }),

      moveAllToVariation: (productId, fromId, toId, toName) =>
        set((state) => {
          if (fromId === toId) return state;
          const sourceIndex = state.items.findIndex((i) => i.product.id === productId && i.variationId === fromId);
          if (sourceIndex < 0) return state;
          const source = state.items[sourceIndex];
          const targetIndex = state.items.findIndex((i) => i.product.id === productId && i.variationId === toId);
          if (targetIndex < 0) {
            return { items: state.items.map((item, index) => index === sourceIndex ? { ...item, variationId: toId, variationName: toName } : item) };
          }
          return {
            items: state.items
              .map((item, index) => index === targetIndex ? { ...item, quantity: item.quantity + source.quantity } : item)
              .filter((_, index) => index !== sourceIndex),
          };
        }),

      clearOrder: () =>
        set({
          draftId: newDraftId(),
          tableNumber: '',
          customerName: '',
          covers: 0,
          pickupCode: '',
          discountType: 'NONE',
          discountPercentage: 0,
          discountReason: '',
          paymentMethod: 'CASH',
          items: [],
        }),

      syncProducts: (products) =>
        set((state) => {
          const items: CartItem[] = [];
          state.items.forEach((item) => {
            const latest = products.find((product) => product.id === item.product.id);
            if (!latest) return;
            const matchedVariation = item.variationId !== null
              ? latest.variations.find((variation) => variation.id === item.variationId)
              : item.variationName ? latest.variations.find((variation) => variation.name === item.variationName) : undefined;
            const variationId = matchedVariation?.id ?? null;
            const existing = items.find((entry) => entry.product.id === latest.id && entry.variationId === variationId);
            if (existing) existing.quantity += item.quantity;
            else items.push({ ...item, product: latest, variationId, variationName: matchedVariation?.name ?? '' });
          });
          return { items };
        }),

      setMenuEventId: (menuEventId) => set({ menuEventId }),
      setDisplayMode: (displayMode) => set({ displayMode }),
      setKitchenDisplayMode: (kitchenDisplayMode) => set({ kitchenDisplayMode }),

      getTotals: () => {
        const { items, discountType, discountPercentage } = get();
        let gross = 0;
        let beverageTotal = 0;

        for (const item of items) {
          const variationPrice = Number(item.product.variations.find((variation) => variation.id === item.variationId)?.price_delta ?? 0);
          const line = (Number(item.product.price) + variationPrice) * item.quantity;
          gross += line;
          if (item.product.is_beverage) beverageTotal += line;
        }

        let discount = 0;
        if (discountType === 'FREE_DRINKS') discount = beverageTotal;
        else if (discountType === 'FREE_ALL') discount = gross;
        else if (discountType === 'PERCENTAGE') {
          discount = Math.round(gross * (discountPercentage / 100) * 100) / 100;
        }

        const net = Math.max(0, Math.round((gross - discount) * 100) / 100);
        return { gross, discount, net };
      },
    }),
    {
      name: 'sagrasoft-cart',
      storage: createJSONStorage(() => ({
        getItem: (name) => {
          const current = sessionStorage.getItem(name);
          if (current !== null) return current;
          const preferences = localStorage.getItem('sagrasoft-view-preferences');
          if (localStorage.getItem('sagrasoft-session-storage-migrated') === '1') {
            return preferences ? JSON.stringify({ state: JSON.parse(preferences), version: 0 }) : null;
          }
          const previous = localStorage.getItem(name) ?? localStorage.getItem(['sagra', 'pos', 'cart'].join('-'));
          if (!previous) return null;
          try {
            const parsed = JSON.parse(previous);
            const state = parsed.state ?? {};
            if (state.userId && (state.items?.length || state.tableNumber || state.customerName || state.pickupCode)) {
              sessionStorage.setItem(`sagrasoft-draft-${state.userId}`, JSON.stringify({ tableNumber: state.tableNumber, customerName: state.customerName, covers: state.covers, pickupCode: state.pickupCode, selectedOrderModeId: state.selectedOrderModeId, menuEventId: state.menuEventId, items: state.items, discountType: state.discountType, discountPercentage: state.discountPercentage, discountReason: state.discountReason, paymentMethod: state.paymentMethod }));
            }
            localStorage.setItem('sagrasoft-session-storage-migrated', '1');
            return JSON.stringify({ state: { displayMode: state.displayMode, kitchenDisplayMode: state.kitchenDisplayMode }, version: parsed.version });
          } catch { return null; }
        },
        setItem: (name, value) => {
          sessionStorage.setItem(name, value);
          try { const state = JSON.parse(value).state; localStorage.setItem('sagrasoft-view-preferences', JSON.stringify({ displayMode: state.displayMode, kitchenDisplayMode: state.kitchenDisplayMode })); } catch { /* Le preferenze sono facoltative. */ }
        },
        removeItem: (name) => sessionStorage.removeItem(name),
      })),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<OrderState> | undefined;
        const hasSavedOrder = Boolean(persisted?.items?.length || persisted?.tableNumber?.trim() || persisted?.customerName?.trim());
        return {
          ...currentState,
          ...persisted,
          orderSubmitting: false,
          takeoverPending: false,
          draftId: typeof persisted?.draftId === 'string' && /^[a-f0-9]{32}$/.test(persisted.draftId) ? persisted.draftId : currentState.draftId,
          paymentMethod: hasSavedOrder ? (persisted?.paymentMethod ?? 'CASH') : 'CASH',
          covers: hasSavedOrder ? (persisted?.covers ?? 0) : currentState.covers,
          items: (persisted?.items ?? []).map((item) => ({
            ...item,
            variationId: item.variationId ?? null,
            variationName: (item as CartItem & { variation?: string }).variationName ??
              (item as CartItem & { variation?: string }).variation ?? '',
            product: {
              ...item.product,
              variations: Array.isArray(item.product.variations) && item.product.variations.every((variation) =>
                variation && typeof variation === 'object' && typeof variation.id === 'number'
              )
                ? item.product.variations
                : [],
            },
          })),
        };
      },
    }
  )
);
