import { useEffect, useMemo, useState } from 'react';
import { Check, Edit3, Tag, Trash2, UserRound, X } from 'lucide-react';
import { AdminEditDialog } from './AdminEditDialog';

type Role = 'ADMIN' | 'OPERATOR' | 'KITCHEN';
interface UserRecord { id: number; name: string; role: Role; is_active: boolean; created_at: string; }
interface UserForm { name: string; pinCode: string; role: Role; is_active: boolean; }
interface UserCategory { id: number; name: string; is_enabled: boolean; }
interface UserOrderMode { id: number; name: string; is_active: boolean; is_enabled: boolean; is_default: boolean; }
const emptyForm: UserForm = { name: '', pinCode: '', role: 'OPERATOR', is_active: true };
const roleLabels: Record<Role, string> = { ADMIN: 'Amministratore', OPERATOR: 'Operatore', KITCHEN: 'Reparto / Cucina' };

export function AdminUsersView({ token, currentUserId, eventId, eventName, onAuthExpired }: { token: string; currentUserId: number; eventId: number | null; eventName: string; onAuthExpired: () => void }) {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [categoryTarget, setCategoryTarget] = useState<UserRecord | null>(null);
  const [categoryAccess, setCategoryAccess] = useState<UserCategory[]>([]);
  const [categorySaving, setCategorySaving] = useState(false);
  const [modeTarget, setModeTarget] = useState<UserRecord | null>(null);
  const [modeAccess, setModeAccess] = useState<UserOrderMode[]>([]);
  const [defaultModeId, setDefaultModeId] = useState<number | null>(null);
  const [modeSaving, setModeSaving] = useState(false);
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/users', { headers });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data.error || 'Impossibile caricare gli utenti.');
      }
      setUsers(data);
      setError('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, [headers]);

  const reset = () => { setEditingId(null); setForm(emptyForm); };
  const edit = (user: UserRecord) => {
    setEditingId(user.id);
    setForm({ name: user.name, pinCode: '', role: user.role, is_active: user.is_active });
    setError(''); setNotice('');
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch(editingId ? `/api/admin/users/${editingId}` : '/api/admin/users', {
        method: editingId ? 'PUT' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, name: form.name.trim(), pinCode: form.pinCode || undefined }),
      });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data?.error || 'Salvataggio utente non riuscito.');
      }
      reset(); await load(); setNotice(editingId ? 'Utente aggiornato.' : 'Utente creato.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };

  const remove = async (user: UserRecord) => {
    if (!window.confirm(`Vuoi cancellare definitivamente l’utente "${user.name}" e i relativi ordini di test?`)) return;
    setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, { method: 'DELETE', headers });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data?.error || 'Cancellazione non riuscita.');
      }
      if (editingId === user.id) reset();
      await load(); setNotice('Utente cancellato.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
  };

  const toggleActive = async (user: UserRecord) => {
    setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: user.name, role: user.role, is_active: !user.is_active }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data.error || 'Aggiornamento utente non riuscito.');
      }
      await load(); setNotice(user.is_active ? 'Utente disattivato.' : 'Utente riattivato.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
  };

  const openCategories = async (user: UserRecord) => {
    if (!eventId) { setError('Seleziona prima una sagra dalla sezione Sagre.'); return; }
    setError(''); setNotice(''); setCategoryTarget(user); setCategoryAccess([]);
    try {
      const response = await fetch(`/api/admin/users/${user.id}/categories?eventId=${eventId}`, { headers });
      const data = await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data.error || 'Impossibile caricare le categorie.');
      setCategoryAccess(data.categories || []);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
  };

  const saveCategories = async () => {
    if (!categoryTarget || !eventId) return;
    setCategorySaving(true); setError('');
    try {
      const enabledCategoryIds = categoryAccess.filter((category) => category.is_enabled).map((category) => category.id);
      const restricted = enabledCategoryIds.length !== categoryAccess.length;
      const response = await fetch(`/api/admin/users/${categoryTarget.id}/categories?eventId=${eventId}`, {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ restricted, enabledCategoryIds }),
      });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Salvataggio categorie non riuscito.');
      setCategoryTarget(null); setNotice(`Categorie aggiornate per ${categoryTarget.name} · ${eventName}.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setCategorySaving(false); }
  };

  const openOrderModes = async (user: UserRecord) => {
    if (!eventId) { setError('Seleziona prima una sagra dalla sezione Sagre.'); return; }
    setError(''); setNotice(''); setModeTarget(user); setModeAccess([]); setDefaultModeId(null);
    try {
      const response = await fetch(`/api/admin/users/${user.id}/order-modes?eventId=${eventId}`, { headers });
      const data = await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data.error || 'Impossibile caricare le modalità.');
      const modes: UserOrderMode[] = data.modes || [];
      setModeAccess(modes);
      setDefaultModeId(modes.find((mode) => mode.is_default)?.id ?? modes.find((mode) => mode.is_enabled)?.id ?? null);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
  };

  const saveOrderModes = async () => {
    if (!modeTarget || !eventId) return;
    const enabledModeIds = modeAccess.filter((mode) => mode.is_active && mode.is_enabled).map((mode) => mode.id);
    if (!enabledModeIds.length || defaultModeId === null || !enabledModeIds.includes(defaultModeId)) { setError('Abilita almeno una modalità e seleziona quella predefinita.'); return; }
    setModeSaving(true); setError('');
    try {
      const response = await fetch(`/api/admin/users/${modeTarget.id}/order-modes?eventId=${eventId}`, {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabledModeIds, defaultModeId }),
      });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Salvataggio modalità non riuscito.');
      setModeTarget(null); setNotice(`Modalità aggiornate per ${modeTarget.name} · ${eventName}.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setModeSaving(false); }
  };

  const userFields = (editing: boolean) => <>
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <label className="text-sm font-semibold text-slate-700">Nome<input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <label className="text-sm font-semibold text-slate-700">{editing ? 'Nuovo PIN (opzionale)' : 'PIN a 4 cifre'}<input required={!editing} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder={editing ? 'Lascia vuoto per mantenerlo' : 'es. 1234'} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <label className="text-sm font-semibold text-slate-700">Tipologia<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">{Object.entries(roleLabels).map(([role, label]) => <option key={role} value={role}>{label}</option>)}</select></label>
      <label className="flex items-center gap-2 self-end rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-5 w-5"/> Accesso attivo</label>
    </div>
  </>;

  return (
    <main className="p-4 md:p-6 max-w-6xl mx-auto w-full space-y-5">
      <header>
        <h2 className="text-2xl font-extrabold text-slate-900">Gestione utenti</h2>
        <p className="text-slate-500">Crea gli accessi, assegna il ruolo e imposta o modifica il PIN a 4 cifre.</p>
      </header>

      <form onSubmit={save} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 md:p-6 space-y-4">
        <h3 className="font-bold text-lg">Nuovo utente</h3>
        {userFields(false)}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{notice}</p>}
        <button disabled={saving} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50 flex items-center gap-2">
          <Check size={18}/>{saving ? 'Salvataggio…' : 'Crea utente'}
        </button>
      </form>

      <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100"><h3 className="font-bold text-lg">Utenti ({users.length})</h3></div>
        {loading ? <p className="p-5 text-slate-500">Caricamento utenti…</p> : users.length === 0 ? <p className="p-5 text-slate-500">Nessun utente presente.</p> : (
          <div className="divide-y divide-slate-100">
            {users.map((user) => (
              <article key={user.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className="rounded-xl bg-slate-100 p-2 text-slate-600"><UserRound size={20}/></span>
                  <div>
                    <p className="font-bold text-slate-900">{user.name}{user.id === currentUserId ? ' · tu' : ''}</p>
                    <p className="text-sm text-slate-500">{roleLabels[user.role]} · {user.is_active ? 'Attivo' : 'Disattivato'}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {user.role !== 'ADMIN' && <><button type="button" disabled={!eventId} onClick={() => void openCategories(user)} title={!eventId ? 'Seleziona una sagra dalla sezione Sagre.' : `Categorie disponibili in ${eventName}`} className="rounded-lg border border-blue-200 px-3 py-2 font-semibold text-blue-800 flex items-center gap-2 disabled:opacity-40"><Tag size={16}/> Categorie</button><button type="button" disabled={!eventId} onClick={() => void openOrderModes(user)} title={!eventId ? 'Seleziona una sagra dalla sezione Sagre.' : `Modalità d’ordine disponibili in ${eventName}`} className="rounded-lg border border-violet-200 px-3 py-2 font-semibold text-violet-800 flex items-center gap-2 disabled:opacity-40">Modalità</button></>}
                  <button type="button" onClick={() => edit(user)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold flex items-center gap-2"><Edit3 size={16}/> Modifica</button>
                  <button type="button" onClick={() => void toggleActive(user)} disabled={user.id === currentUserId} className={`rounded-lg px-3 py-2 font-semibold disabled:opacity-40 ${user.is_active ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>{user.is_active ? 'Disattiva' : 'Riattiva'}</button>
                  <button type="button" onClick={() => void remove(user)} disabled={user.id === currentUserId} className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800 flex items-center gap-2 disabled:opacity-40"><Trash2 size={16}/> Cancella</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {editingId && <AdminEditDialog title={`Modifica utente · ${form.name}`} saving={saving} onClose={reset} onSubmit={save}>
        {userFields(true)}{error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
      </AdminEditDialog>}
      {categoryTarget && <div role="dialog" aria-modal="true" aria-labelledby="user-categories-title" onClick={(event) => { if (event.target === event.currentTarget && !categorySaving) setCategoryTarget(null); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
        <section className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3"><div><h3 id="user-categories-title" className="text-xl font-extrabold">Categorie per {categoryTarget.name}</h3><p className="mt-1 text-sm text-slate-500">Edizione: {eventName}</p></div><button type="button" disabled={categorySaving} onClick={() => setCategoryTarget(null)} aria-label="Chiudi" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20}/></button></div>
          <p className="my-4 text-sm text-slate-600">Seleziona le categorie che questo utente può vedere e inserire negli ordini. Se sono tutte selezionate, resterà abilitato anche alle nuove categorie aggiunte in seguito.</p>
          <div className="max-h-[50vh] space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
            {categoryAccess.length ? categoryAccess.map((category) => <label key={category.id} className="flex cursor-pointer items-center gap-3 rounded-lg p-2 hover:bg-slate-50"><input type="checkbox" checked={category.is_enabled} onChange={(e) => setCategoryAccess((current) => current.map((item) => item.id === category.id ? { ...item, is_enabled: e.target.checked } : item))} className="h-5 w-5"/><span className="font-medium">{category.name}</span></label>) : <p className="p-2 text-sm text-slate-500">Nessuna categoria disponibile per questa edizione.</p>}
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={categorySaving} onClick={() => setCategoryTarget(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={categorySaving} onClick={() => void saveCategories()} className="rounded-lg bg-blue-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">{categorySaving ? 'Salvataggio…' : 'Salva categorie'}</button></div>
        </section>
      </div>}
      {modeTarget && <div role="dialog" aria-modal="true" aria-labelledby="user-order-modes-title" onClick={(event) => { if (event.target === event.currentTarget && !modeSaving) setModeTarget(null); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
        <section className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3"><div><h3 id="user-order-modes-title" className="text-xl font-extrabold">Modalità per {modeTarget.name}</h3><p className="mt-1 text-sm text-slate-500">Edizione: {eventName}</p></div><button type="button" disabled={modeSaving} onClick={() => setModeTarget(null)} aria-label="Chiudi" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20}/></button></div>
          <p className="my-4 text-sm text-slate-600">Seleziona i flussi che l’utente può usare. Imposta anche quale viene preselezionato all’apertura della cassa.</p>
          <div className="max-h-[50vh] space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
            {modeAccess.length ? modeAccess.map((mode) => <div key={mode.id} className={`flex items-center gap-3 rounded-lg p-2 ${mode.is_active ? 'hover:bg-slate-50' : 'opacity-50'}`}>
              <input type="checkbox" disabled={!mode.is_active || modeSaving} checked={mode.is_enabled && mode.is_active} onChange={(event) => {
                const checked = event.target.checked;
                setModeAccess((current) => current.map((item) => item.id === mode.id ? { ...item, is_enabled: checked } : item));
                if (checked && defaultModeId === null) setDefaultModeId(mode.id);
                if (!checked && defaultModeId === mode.id) setDefaultModeId(modeAccess.find((item) => item.id !== mode.id && item.is_active && item.is_enabled)?.id ?? null);
              }} className="h-5 w-5"/>
              <span className="min-w-0 flex-1 font-medium">{mode.name}{!mode.is_active && <span className="ml-2 text-xs text-slate-500">Disattivata</span>}</span>
              <label className="flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-600"><input type="radio" disabled={!mode.is_enabled || !mode.is_active || modeSaving} checked={defaultModeId === mode.id} onChange={() => setDefaultModeId(mode.id)} name="default-order-mode"/> Predefinita</label>
            </div>) : <p className="p-2 text-sm text-slate-500">Nessuna modalità configurata in questa sagra.</p>}
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={modeSaving} onClick={() => setModeTarget(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={modeSaving || modeAccess.filter((mode) => mode.is_active && mode.is_enabled).length === 0} onClick={() => void saveOrderModes()} className="rounded-lg bg-blue-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">{modeSaving ? 'Salvataggio…' : 'Salva modalità'}</button></div>
        </section>
      </div>}
    </main>
  );
}
