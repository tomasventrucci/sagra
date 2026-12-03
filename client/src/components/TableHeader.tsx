import { Plus, Minus } from 'lucide-react';
import { useOrderStore } from '../store/useOrderStore';

export function TableHeader() {
  const store = useOrderStore();

  return (
    <div className="bg-white p-3 rounded-xl shadow-sm grid grid-cols-12 gap-2 items-center">
      <div className="col-span-3">
        <label className="block text-xs font-bold text-slate-500 uppercase">Tavolo *</label>
        <input
          type="text"
          placeholder="Es. 14"
          value={store.tableNumber}
          onChange={(e) => store.setTableInfo(e.target.value, store.customerName, store.covers)}
          className="w-full mt-1 px-3 py-2 border-2 border-slate-300 rounded-lg text-base font-bold focus:border-blue-600 outline-none"
        />
      </div>
      <div className="col-span-5">
        <label className="block text-xs font-bold text-slate-500 uppercase">Cliente *</label>
        <input
          type="text"
          placeholder="Es. Mario Rossi"
          value={store.customerName}
          onChange={(e) => store.setTableInfo(store.tableNumber, e.target.value, store.covers)}
          className="w-full mt-1 px-3 py-2 border-2 border-slate-300 rounded-lg text-base font-semibold focus:border-blue-600 outline-none"
        />
      </div>
      <div className="col-span-4">
        <label className="block text-xs font-bold text-slate-500 uppercase">Coperti</label>
        <div className="flex items-center mt-1 border-2 border-slate-300 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => store.setTableInfo(store.tableNumber, store.customerName, store.covers - 1)}
            className="px-3 py-2 bg-slate-100 active:bg-slate-200 font-bold"
          >
            <Minus size={18} />
          </button>
          <span className="flex-1 text-center font-bold text-lg">{store.covers}</span>
          <button
            type="button"
            onClick={() => store.setTableInfo(store.tableNumber, store.customerName, store.covers + 1)}
            className="px-3 py-2 bg-slate-100 active:bg-slate-200 font-bold"
          >
            <Plus size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
