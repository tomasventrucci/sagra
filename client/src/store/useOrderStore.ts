import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type UserRole = 'ADMIN' | 'OPERATOR' | 'KITCHEN';
export type DiscountType = 'NONE' | 'FREE_DRINKS' | 'FREE_ALL' | 'PERCENTAGE';

export interface Product {
  id: number;
  category_id: number;
  name: string;
  price: number;
  track_stock: boolean;
  stock_qty: number;
  is_beverage: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
  notes: string;
}

interface OrderState {
  isAuthenticated: boolean;
  userId: number;
  operatorName: string;
  userRole: UserRole;
  tableNumber: string;
  customerName: string;
  covers: number;
  discountType: DiscountType;
  discountPercentage: number;
  discountReason: string;
  paymentMethod: 'CASH' | 'POS';
  items: CartItem[];

  loginUser: (id: number, name: string, role: UserRole) => void;
  logoutUser: () => void;

  setTableInfo: (tableNumber: string, customerName: string, covers: number) => void;
  setDiscount: (type: DiscountType, percentage?: number, reason?: string) => void;
  setPaymentMethod: (method: 'CASH' | 'POS') => void;
  addItem: (product: Product) => void;
  updateQty: (productId: number, delta: number) => void;
  updateNotes: (productId: number, notes: string) => void;
  clearOrder: () => void;
  getTotals: () => { gross: number; discount: number; net: number };
}

export const useOrderStore = create<OrderState>()(
  persist(
    (set, get) => ({
      userId: 0,
      operatorName: '',
      tableNumber: '',
      customerName: '',
      covers: 2,
      discountType: 'NONE',
      discountPercentage: 0,
      discountReason: '',
      paymentMethod: 'CASH',
      items: [],
      isAuthenticated: false,
      userRole: 'OPERATOR',

      loginUser: (userId, operatorName, userRole) =>
        set({
          isAuthenticated: true,
          userId,
          operatorName,
          userRole,
        }),

      logoutUser: () =>
        set({
          isAuthenticated: false,
          userId: 0,
          operatorName: '',
          userRole: 'OPERATOR',
          tableNumber: '',
          customerName: '',
          covers: 2,
          discountType: 'NONE',
          discountPercentage: 0,
          discountReason: '',
          items: [],
        }),


      setTableInfo: (tableNumber, customerName, covers) =>
        set({ tableNumber, customerName, covers: Math.max(1, covers) }),

      setDiscount: (discountType, discountPercentage = 0, discountReason = '') =>
        set({ discountType, discountPercentage, discountReason }),

      setPaymentMethod: (paymentMethod) => set({ paymentMethod }),

      addItem: (product) =>
        set((state) => {
          const existing = state.items.find((i) => i.product.id === product.id);
          if (existing) {
            if (product.track_stock && existing.quantity >= product.stock_qty) return state;
            return {
              items: state.items.map((i) =>
                i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
              ),
            };
          }
          if (product.track_stock && product.stock_qty <= 0) return state;
          return { items: [...state.items, { product, quantity: 1, notes: '' }] };
        }),

      updateQty: (productId, delta) =>
        set((state) => ({
          items: state.items
            .map((i) => {
              if (i.product.id !== productId) return i;
              const nextQty = i.quantity + delta;
              if (i.product.track_stock && nextQty > i.product.stock_qty) return i;
              return { ...i, quantity: nextQty };
            })
            .filter((i) => i.quantity > 0),
        })),

      updateNotes: (productId, notes) =>
        set((state) => ({
          items: state.items.map((i) => (i.product.id === productId ? { ...i, notes } : i)),
        })),

      clearOrder: () =>
        set({
          tableNumber: '',
          customerName: '',
          covers: 2,
          discountType: 'NONE',
          discountPercentage: 0,
          discountReason: '',
          items: [],
        }),

      getTotals: () => {
        const { items, discountType, discountPercentage } = get();
        let gross = 0;
        let beverageTotal = 0;

        for (const item of items) {
          const line = Number(item.product.price) * item.quantity;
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
    { name: 'sagra-pos-cart' }
  )
);
