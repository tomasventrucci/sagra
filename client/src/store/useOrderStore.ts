import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type UserRole = 'ADMIN' | 'OPERATOR' | 'KITCHEN';
export type DiscountType = 'NONE' | 'FREE_DRINKS' | 'FREE_ALL' | 'PERCENTAGE';
export type DisplayMode = 'PC' | 'MOBILE';

const initialDisplayMode = (): DisplayMode => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches ? 'MOBILE' : 'PC';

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
  orderModes: OrderMode[];
  selectedOrderModeId: number | null;
  tableNumber: string;
  customerName: string;
  covers: number;
  pickupCode: string;
  discountType: DiscountType;
  discountPercentage: number;
  discountReason: string;
  paymentMethod: 'CASH' | 'POS';
  items: CartItem[];

  loginUser: (id: number, name: string, role: UserRole, token: string, cashChangeEnabled: boolean) => void;
  logoutUser: () => void;

  setTableInfo: (tableNumber: string, customerName: string, covers: number) => void;
  setOrderModes: (modes: OrderMode[]) => void;
  setSelectedOrderMode: (id: number) => void;
  setPickupCode: (code: string) => void;
  setDiscount: (type: DiscountType, percentage?: number, reason?: string) => void;
  setPaymentMethod: (method: 'CASH' | 'POS') => void;
  addItem: (product: Product, variationId?: number | null, variationName?: string) => void;
  updateQty: (productId: number, variationId: number | null, delta: number) => void;
  moveOneToVariation: (productId: number, fromId: number | null, toId: number | null, toName: string) => void;
  moveAllToVariation: (productId: number, fromId: number | null, toId: number | null, toName: string) => void;
  clearOrder: () => void;
  getTotals: () => { gross: number; discount: number; net: number };
  syncProducts: (products: Product[]) => void;
  setMenuEventId: (eventId: number) => void;
  setDisplayMode: (mode: DisplayMode) => void;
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

      loginUser: (userId, operatorName, userRole, sessionToken, cashChangeEnabled) =>
        set({
          isAuthenticated: true,
          userId,
          operatorName,
          userRole,
          cashChangeEnabled,
          sessionToken,
        }),

      logoutUser: () =>
        set({
          isAuthenticated: false,
          userId: 0,
          operatorName: '',
          userRole: 'OPERATOR',
          cashChangeEnabled: false,
          sessionToken: '',
          tableNumber: '',
          customerName: '',
          covers: 0,
          pickupCode: '',
          orderModes: [],
          selectedOrderModeId: null,
          discountType: 'NONE',
          discountPercentage: 0,
          discountReason: '',
          items: [],
        }),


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
          tableNumber: '',
          customerName: '',
          covers: 0,
          pickupCode: '',
          discountType: 'NONE',
          discountPercentage: 0,
          discountReason: '',
          items: [],
        }),

      syncProducts: (products) =>
        set((state) => ({
          items: state.items.filter((item) => products.some((product) => product.id === item.product.id)).map((item) => {
            const latest = products.find((product) => product.id === item.product.id);
            if (!latest) return item;
            const matchedVariation = item.variationName ? latest.variations.find((variation) => variation.name === item.variationName) : undefined;
            return {
              ...item,
              variationId: item.variationId ?? matchedVariation?.id ?? null,
              product: latest,
            };
          }),
        })),

      setMenuEventId: (menuEventId) => set({ menuEventId }),
      setDisplayMode: (displayMode) => set({ displayMode }),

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
          const current = localStorage.getItem(name);
          if (current !== null) return current;
          // Legge la vecchia chiave una volta per conservare sessione e carrello.
          const previousName = ['sagra', 'pos', 'cart'].join('-');
          const previous = localStorage.getItem(previousName);
          if (previous !== null) {
            localStorage.setItem(name, previous);
            localStorage.removeItem(previousName);
          }
          return previous;
        },
        setItem: (name, value) => localStorage.setItem(name, value),
        removeItem: (name) => localStorage.removeItem(name),
      })),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<OrderState> | undefined;
        const hasSavedOrder = Boolean(persisted?.items?.length || persisted?.tableNumber?.trim() || persisted?.customerName?.trim());
        return {
          ...currentState,
          ...persisted,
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
