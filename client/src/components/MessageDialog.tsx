import { useEffect, useRef } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

type MessageDialogProps = {
  title: string;
  message: string;
  onClose: () => void;
  messageClassName?: string;
};

type ConfirmationDialogProps = Omit<MessageDialogProps, 'onClose'> & {
  onCancel: () => void;
  onConfirm: () => void;
  cancelLabel?: string;
  confirmLabel?: string;
};

function MessageDialogBase({ variant, title, message, onClose, messageClassName = 'text-sm' }: MessageDialogProps & { variant: 'info' | 'error' }) {
  const okButton = useRef<HTMLButtonElement>(null);
  const isError = variant === 'error';

  useEffect(() => { okButton.current?.focus(); }, []);

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4" role={isError ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="message-dialog-title" aria-describedby="message-dialog-description">
    <section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl md:p-6">
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 rounded-full p-2 ${isError ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`} aria-hidden="true">
          {isError ? <AlertCircle size={22}/> : <CheckCircle2 size={22}/>}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="message-dialog-title" className={`text-lg font-extrabold ${isError ? 'text-red-900' : 'text-slate-900'}`}>{title}</h2>
          <p id="message-dialog-description" className={`mt-2 whitespace-pre-wrap leading-relaxed text-slate-700 ${messageClassName}`}>{message}</p>
        </div>
      </div>
      <div className="mt-6 flex justify-end">
        <button ref={okButton} type="button" onClick={onClose} className={`min-w-24 rounded-xl px-5 py-2.5 font-bold text-white focus:outline-none focus:ring-4 ${isError ? 'bg-red-700 hover:bg-red-800 focus:ring-red-200' : 'bg-blue-700 hover:bg-blue-800 focus:ring-blue-200'}`}>OK</button>
      </div>
    </section>
  </div>;
}

export function InfoDialog(props: MessageDialogProps) {
  return <MessageDialogBase {...props} variant="info"/>;
}

export function ErrorDialog(props: MessageDialogProps) {
  return <MessageDialogBase {...props} variant="error"/>;
}

export function ConfirmationDialog({ title, message, onCancel, onConfirm, cancelLabel = 'Annulla', confirmLabel = 'Prosegui' }: ConfirmationDialogProps) {
  const confirmButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { confirmButton.current?.focus(); }, []);

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4" role="alertdialog" aria-modal="true" aria-labelledby="confirmation-dialog-title" aria-describedby="confirmation-dialog-description">
    <section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl md:p-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 rounded-full bg-blue-100 p-2 text-blue-700" aria-hidden="true"><CheckCircle2 size={22}/></span>
        <div className="min-w-0 flex-1">
          <h2 id="confirmation-dialog-title" className="text-lg font-extrabold text-slate-900">{title}</h2>
          <p id="confirmation-dialog-description" className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{message}</p>
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50">{cancelLabel}</button>
        <button ref={confirmButton} type="button" onClick={onConfirm} className="rounded-xl bg-blue-700 px-5 py-2.5 font-bold text-white hover:bg-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-200">{confirmLabel}</button>
      </div>
    </section>
  </div>;
}
