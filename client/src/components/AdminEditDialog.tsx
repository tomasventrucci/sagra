import type { FormEvent, ReactNode } from 'react';
import { X } from 'lucide-react';

interface AdminEditDialogProps {
  title: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
  saveLabel?: string;
  savingLabel?: string;
  showSaveButton?: boolean;
  saveDisabled?: boolean;
  maxWidthClass?: string;
}

export function AdminEditDialog({ title, saving, onClose, onSubmit, children, saveLabel = 'Salva modifiche', savingLabel = 'Salvataggio…', showSaveButton = true, saveDisabled = false, maxWidthClass = 'max-w-2xl' }: AdminEditDialogProps) {
  return <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
    <form onSubmit={onSubmit} className={`max-h-[90vh] w-full ${maxWidthClass} overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl md:p-6`}>
      <header className="mb-5 flex items-center justify-between gap-4">
        <h2 className="text-xl font-extrabold text-slate-900">{title}</h2>
        <button type="button" disabled={saving} onClick={onClose} aria-label="Chiudi modifica" className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={20}/></button>
      </header>
      <div className="space-y-4">{children}</div>
      <footer className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <button type="button" disabled={saving} onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 disabled:opacity-50">Annulla</button>
        {showSaveButton && <button type="submit" disabled={saving || saveDisabled} className="rounded-xl bg-blue-700 px-5 py-2.5 font-bold text-white disabled:opacity-50">{saving ? savingLabel : saveLabel}</button>}
      </footer>
    </form>
  </div>;
}
