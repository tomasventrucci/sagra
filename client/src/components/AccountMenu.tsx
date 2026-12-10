import { useEffect, useRef } from 'react';
import { History, LayoutGrid, List, LogOut, Menu, Monitor, PanelsTopLeft, ShoppingCart, TabletSmartphone, X } from 'lucide-react';
import type { DisplayMode, KitchenDisplayMode } from '../store/useOrderStore';

type Props = {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  name: string;
  isAdmin: boolean;
  isKitchen?: boolean;
  activeTab?: 'POS' | 'HISTORY';
  onCash?: () => void;
  onHistory?: () => void;
  displayMode?: DisplayMode;
  onDisplayMode?: (mode: DisplayMode) => void;
  kitchenDisplayMode?: KitchenDisplayMode;
  onKitchenDisplayMode?: (mode: KitchenDisplayMode) => void;
  fontScale?: number;
  fontScaleBusy?: boolean;
  onFontScale?: (value: number) => void;
  onLogout: () => void;
};

export function AccountMenu({ open, onOpen, onClose, name, isAdmin, isKitchen = false, activeTab, onCash, onHistory, displayMode, onDisplayMode, kitchenDisplayMode = 'ALL', onKitchenDisplayMode, fontScale = 100, fontScaleBusy, onFontScale, onLogout }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) trigger.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    panel.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (!panel.current?.contains(document.activeElement)) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab' || !panel.current) return;
      const buttons = Array.from(panel.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return <>
    <button ref={trigger} type="button" onClick={onOpen} aria-label="Apri menu" aria-expanded={open} aria-controls="account-menu" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-white hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400"><Menu size={24}/></button>
    {open && <div className="fixed inset-0 z-[80] flex justify-end" role="presentation">
      <button type="button" aria-label="Chiudi menu" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-slate-950/60" />
      <aside ref={panel} id="account-menu" role="dialog" aria-modal="true" aria-labelledby="account-menu-title" className="account-menu-enter relative flex h-full w-[min(85vw,22rem)] flex-col overflow-y-auto bg-white p-4 text-slate-900 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="min-w-0"><img src="/branding/logo-scritta.png" alt="SagraSoft" className="mb-2 h-auto w-32 max-w-full" /><h2 id="account-menu-title" className="text-lg font-extrabold">Menu</h2><p className="break-words text-sm text-slate-600">{name}</p></div>
          <button type="button" onClick={onClose} aria-label="Chiudi menu" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"><X size={22}/></button>
        </div>
        {!isAdmin && <nav aria-label="Menu operatore" className="flex flex-col gap-2 py-4">
          {!isKitchen && <><button type="button" onClick={onCash} aria-current={activeTab === 'POS' ? 'page' : undefined} className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-left font-semibold ${activeTab === 'POS' ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-100'}`}><ShoppingCart size={20}/> Cassa</button>
          <button type="button" onClick={onHistory} aria-current={activeTab === 'HISTORY' ? 'page' : undefined} className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-left font-semibold ${activeTab === 'HISTORY' ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-100'}`}><History size={20}/> I miei ordini</button></>}
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="mb-2 font-semibold">Dimensione testo</p>
            <div className="flex items-center gap-2" role="group" aria-label="Dimensione testo">
              <button type="button" aria-label="Riduci dimensione testo" disabled={fontScaleBusy || fontScale <= 90} onClick={() => onFontScale?.(fontScale - 10)} className="min-h-11 min-w-12 rounded-lg border border-slate-300 bg-white px-3 font-bold disabled:opacity-40">−</button>
              <button type="button" aria-label={`Dimensione testo ${fontScale} per cento, ripristina dimensione standard`} disabled={fontScaleBusy || fontScale === 100} onClick={() => onFontScale?.(100)} className="min-h-11 min-w-16 rounded-lg border border-slate-300 bg-white px-2 font-semibold disabled:opacity-70">{fontScale}%</button>
              <button type="button" aria-label="Aumenta dimensione testo" disabled={fontScaleBusy || fontScale >= 130} onClick={() => onFontScale?.(fontScale + 10)} className="min-h-11 min-w-12 rounded-lg border border-slate-300 bg-white px-3 font-bold disabled:opacity-40">+</button>
            </div>
          </div>
          {!isKitchen && <div className="rounded-xl bg-slate-50 p-3">
            <p className="mb-2 flex items-center gap-2 font-semibold"><Monitor size={20}/> Visualizzazione</p>
            <div className="grid grid-cols-2 gap-1" role="group" aria-label="Visualizzazione dispositivo">
              {([
                { mode: 'PC', label: 'PC', Icon: Monitor },
                { mode: 'MOBILE', label: 'Tablet / smartphone', Icon: TabletSmartphone },
              ] as const).map(({ mode, label, Icon }) => <button key={mode} type="button" aria-pressed={displayMode === mode} onClick={() => onDisplayMode?.(mode)} className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-xs font-semibold ${displayMode === mode ? 'bg-blue-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}><Icon size={18} aria-hidden="true"/><span className="break-words">{label}</span></button>)}
            </div>
          </div>}
          {isKitchen && <div className="rounded-xl bg-slate-50 p-3">
            <p className="mb-2 flex items-center gap-2 font-semibold"><LayoutGrid size={20}/> Visualizzazione articoli</p>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label="Visualizzazione articoli">
              {([
                { mode: 'ALL', label: 'Tutti', Icon: LayoutGrid },
                { mode: 'CATEGORIES', label: 'Gruppi', Icon: List },
                { mode: 'TABS', label: 'Categorie', Icon: PanelsTopLeft },
              ] as const).map(({ mode, label, Icon }) => <button key={mode} type="button" aria-pressed={kitchenDisplayMode === mode} onClick={() => onKitchenDisplayMode?.(mode)} className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-xs font-semibold ${kitchenDisplayMode === mode ? 'bg-blue-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}><Icon size={18} aria-hidden="true"/><span className="break-words">{label}</span></button>)}
            </div>
          </div>}
        </nav>}
        <div className="mt-auto border-t border-slate-200 pt-4"><button type="button" onClick={onLogout} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-bold text-red-700 hover:bg-red-50"><LogOut size={20}/> Esci</button></div>
      </aside>
    </div>}
  </>;
}
