import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useOrderStore } from '../store/useOrderStore';

export function TableHeader() {
  const store = useOrderStore();
  const tableInputRef = useRef<HTMLInputElement>(null);
  const customerInputRef = useRef<HTMLInputElement>(null);
  const coversInputRef = useRef<HTMLInputElement>(null);
  const pagerInputRef = useRef<HTMLInputElement>(null);
  const [coversDraft, setCoversDraft] = useState(String(store.covers));
  const selectedMode = store.orderModes.find((mode) => mode.id === store.selectedOrderModeId);
  const fieldCount = selectedMode ? [selectedMode.requires_table, selectedMode.requires_customer, selectedMode.requires_covers, selectedMode.requires_pager].filter(Boolean).length : 0;
  const columns = fieldCount > 3 ? 2 : Math.max(fieldCount, 1);

  useEffect(() => setCoversDraft(String(store.covers)), [store.covers]);
  useEffect(() => {
    if (selectedMode?.requires_table) tableInputRef.current?.focus();
    else if (selectedMode?.requires_customer) customerInputRef.current?.focus();
    else if (selectedMode?.requires_covers) coversInputRef.current?.focus();
    else if (selectedMode?.requires_pager) pagerInputRef.current?.focus();
  }, [selectedMode?.id]);

  const focusNext = (event: React.KeyboardEvent<HTMLInputElement>, next: React.RefObject<HTMLInputElement | null> | null) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    next?.current?.focus();
  };

  return (
    <div className="grid grid-cols-12 items-center gap-2 rounded-xl bg-white p-3 shadow-sm">
      {store.orderModes.length > 1 && <div className="col-span-12">
        <p className="mb-1 block text-xs font-bold uppercase text-slate-500">Modalità ordine</p>
        <div className="flex flex-wrap gap-1.5">{store.orderModes.map((mode) => <button key={mode.id} type="button" aria-pressed={mode.id === selectedMode?.id} onClick={() => store.setSelectedOrderMode(mode.id)} className={`rounded-lg px-3 py-2 text-sm font-bold ${mode.id === selectedMode?.id ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{mode.name}</button>)}</div>
      </div>}
      <div className="col-span-12 grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {selectedMode?.requires_table && <label className="min-w-0 text-xs font-bold uppercase text-slate-500">Tavolo *<input ref={tableInputRef} type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="next" autoComplete="off" required placeholder="Es. 14" value={store.tableNumber} onKeyDown={(event) => focusNext(event, selectedMode.requires_customer ? customerInputRef : selectedMode.requires_covers ? coversInputRef : selectedMode.requires_pager ? pagerInputRef : null)} onChange={(event) => store.setTableInfo(event.target.value.replace(/\D/g, ''), store.customerName, store.covers)} className="mt-1 w-full rounded-lg border-2 border-slate-300 px-3 py-2 text-base font-bold text-slate-900 outline-none focus:border-blue-600" /></label>}
        {selectedMode?.requires_customer && <label className="min-w-0 text-xs font-bold uppercase text-slate-500">Cliente *<input ref={customerInputRef} type="text" enterKeyHint="next" autoComplete="off" required placeholder="Es. Mario Rossi" value={store.customerName} onKeyDown={(event) => focusNext(event, selectedMode.requires_covers ? coversInputRef : selectedMode.requires_pager ? pagerInputRef : null)} onChange={(event) => store.setTableInfo(store.tableNumber, event.target.value, store.covers)} className="mt-1 w-full rounded-lg border-2 border-slate-300 px-3 py-2 text-base font-semibold text-slate-900 outline-none focus:border-blue-600" /></label>}
        {selectedMode?.requires_covers && <label className="min-w-0 text-xs font-bold uppercase text-slate-500">Coperti *<div className="mt-1 flex items-center overflow-hidden rounded-lg border-2 border-slate-300">
          <button type="button" onClick={() => store.setTableInfo(store.tableNumber, store.customerName, Math.max(0, store.covers - 1))} aria-label="Diminuisci coperti" className="shrink-0 bg-slate-100 px-2 py-2 font-bold active:bg-slate-200"><Minus size={18}/></button>
          <input ref={coversInputRef} type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" autoComplete="off" required aria-label="Numero coperti" value={coversDraft} onFocus={(event) => event.currentTarget.select()} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (selectedMode.requires_pager) pagerInputRef.current?.focus(); else event.currentTarget.blur(); } }} onChange={(event) => { const digits = event.target.value.replace(/\D/g, ''); setCoversDraft(digits); if (digits !== '') store.setTableInfo(store.tableNumber, store.customerName, Number(digits)); }} onBlur={() => { if (coversDraft === '') { setCoversDraft('0'); store.setTableInfo(store.tableNumber, store.customerName, 0); } else setCoversDraft(String(Number(coversDraft))); }} className="min-w-0 flex-1 border-0 bg-transparent p-1 text-center text-lg font-bold text-slate-900 outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500" />
          <button type="button" onClick={() => store.setTableInfo(store.tableNumber, store.customerName, store.covers + 1)} aria-label="Aumenta coperti" className="shrink-0 bg-slate-100 px-2 py-2 font-bold active:bg-slate-200"><Plus size={18}/></button>
        </div></label>}
        {selectedMode?.requires_pager && <label className="min-w-0 text-xs font-bold uppercase text-slate-500">Cercapersone *<input ref={pagerInputRef} type="text" inputMode="numeric" pattern="[0-9]{1,12}" maxLength={12} enterKeyHint="done" autoComplete="off" required placeholder="Numero" value={store.pickupCode} onKeyDown={(event) => focusNext(event, null)} onChange={(event) => store.setPickupCode(event.target.value)} className="mt-1 w-full rounded-lg border-2 border-slate-300 px-3 py-2 text-base font-bold text-slate-900 outline-none focus:border-blue-600" /></label>}
      </div>
    </div>
  );
}
