import { useEffect, useState } from 'react';
import { Plus, Minus } from 'lucide-react';
import { useOrderStore } from '../store/useOrderStore';

export function TableHeader() {
  const store = useOrderStore();
  const [coversDraft, setCoversDraft] = useState(String(store.covers));

  useEffect(() => setCoversDraft(String(store.covers)), [store.covers]);

  return (
    <div className="bg-white p-3 rounded-xl shadow-sm grid grid-cols-12 gap-2 items-center">
      <div className="col-span-3">
        <label className="block text-xs font-bold text-slate-500 uppercase">Tavolo *</label>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          enterKeyHint="next"
          autoComplete="off"
          required
          placeholder="Es. 14"
          value={store.tableNumber}
          onChange={(e) => store.setTableInfo(e.target.value.replace(/\D/g, ''), store.customerName, store.covers)}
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
            aria-label="Diminuisci coperti"
            className="shrink-0 px-2 py-2 bg-slate-100 active:bg-slate-200 font-bold sm:px-2.5"
          >
            <Minus size={18} />
          </button>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            enterKeyHint="done"
            autoComplete="off"
            aria-label="Numero coperti"
            value={coversDraft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '');
              setCoversDraft(digits);
              if (digits && Number(digits) >= 1) store.setTableInfo(store.tableNumber, store.customerName, Number(digits));
            }}
            onBlur={() => {
              if (!coversDraft || Number(coversDraft) < 1) setCoversDraft(String(store.covers));
              else setCoversDraft(String(Number(coversDraft)));
            }}
            className="min-w-0 flex-1 border-0 bg-transparent p-1 text-center text-lg font-bold outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={() => store.setTableInfo(store.tableNumber, store.customerName, store.covers + 1)}
            aria-label="Aumenta coperti"
            className="shrink-0 px-2 py-2 bg-slate-100 active:bg-slate-200 font-bold sm:px-2.5"
          >
            <Plus size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
