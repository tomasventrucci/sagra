import { useEffect, useState } from 'react';
import { ErrorDialog, InfoDialog } from './MessageDialog';

type Props = { token: string; eventId: number | null; eventName: string; onAuthExpired: () => void };

export function AdminPaymentsView({ token, eventId, eventName, onAuthExpired }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    setEnabled(false); setImage(null);
    if (!eventId) return;
    setBusy(true);
    fetch(`/api/admin/satispay?eventId=${eventId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => { if (r.status === 401) { onAuthExpired(); return null; } const data = await r.json(); if (!r.ok) throw new Error(data.error); return data; })
      .then((data) => { if (active && data) { setEnabled(data.enabled); setImage(data.image); } })
      .catch((e) => { if (active) setError(e.message || 'Impossibile caricare la configurazione.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [eventId, token, onAuthExpired]);
  const selectImage = (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 1048576) { setError('Seleziona un’immagine PNG o JPEG di massimo 1 MB.'); return; }
    const reader = new FileReader(); reader.onload = () => setImage(String(reader.result)); reader.onerror = () => setError('Impossibile leggere il file.'); reader.readAsDataURL(file);
  };
  const save = async () => {
    if (!eventId) return;
    if (enabled && !image) { setError('Carica il QR code prima di abilitare Satispay.'); return; }
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/satispay?eventId=${eventId}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled, image }) });
      if (r.status === 401) { onAuthExpired(); return; }
      const data = await r.json(); if (!r.ok) throw new Error(data.error); setNotice('Configurazione Satispay salvata.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Impossibile salvare.'); } finally { setBusy(false); }
  };
  return <main className="mx-auto w-full max-w-4xl space-y-4 p-4">
    {error && <ErrorDialog title="Configurazione Satispay" message={error} onClose={() => setError('')}/>}
    {notice && <InfoDialog title="Configurazione Satispay" message={notice} onClose={() => setNotice('')}/>}
    <header><h2 className="text-2xl font-extrabold">Pagamenti</h2><p className="text-slate-500">Sagra in configurazione: {eventName || 'nessuna'}</p></header>
    {!eventId ? <p>Seleziona una sagra dal menu Sagre.</p> : <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-xl font-bold">Satispay</h3>
      <p className="text-sm text-slate-600">Carica il QR code Business dell’attività. Il cliente inserisce l’importo e l’operatore verifica il pagamento sull’app Satispay Business.</p>
      <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} disabled={busy} className="h-5 w-5"/> Abilita Satispay per questa sagra</label>
      {image && <img src={image} alt="Anteprima QR code Satispay" className="max-h-64 max-w-full rounded-lg border bg-white p-2 object-contain"/>}
      <div className="flex flex-wrap gap-2"><label className="cursor-pointer rounded-lg border border-slate-300 px-4 py-2 font-semibold">{image ? 'Sostituisci QR' : 'Carica QR'}<input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={busy} onChange={(e) => { selectImage(e.target.files?.[0]); e.target.value = ''; }}/></label>{image && <button type="button" disabled={busy} onClick={() => { setImage(null); setEnabled(false); }} className="rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-700">Elimina QR</button>}</div>
      <p className="text-sm text-slate-500">PNG o JPEG, massimo 1 MB. Scansiona l’anteprima per verificare che sia leggibile.</p>
      <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-blue-700 px-5 py-2.5 font-bold text-white disabled:opacity-50">{busy ? 'Attendere…' : 'Salva'}</button>
    </section>}
  </main>;
}
