import { useEffect, useMemo, useState } from 'react';
import { Check, Edit3, Trash2, UserRound } from 'lucide-react';
import { AdminEditDialog } from './AdminEditDialog';

type Role = 'ADMIN' | 'OPERATOR' | 'KITCHEN';
interface UserRecord { id: number; name: string; role: Role; is_active: boolean; cash_change_enabled: boolean; created_at: string; }
interface UserForm { name: string; pinCode: string; role: Role; is_active: boolean; cash_change_enabled: boolean; }
interface UserCategory { id: number; name: string; is_enabled: boolean; }
interface UserOrderMode { id: number; name: string; is_active: boolean; is_enabled: boolean; is_default: boolean; }
interface KitchenProduct { id: number; name: string; category_name: string; is_active: boolean; is_enabled: boolean; }
const emptyForm: UserForm = { name: '', pinCode: '', role: 'OPERATOR', is_active: true, cash_change_enabled: false };
const roleLabels: Record<Role, string> = { ADMIN: 'Amministratore', OPERATOR: 'Operatore', KITCHEN: 'Reparto / Cucina' };

export function AdminUsersView({ token, currentUserId, eventId, eventName, onAuthExpired }: { token: string; currentUserId: number; eventId: number | null; eventName: string; onAuthExpired: () => void }) {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editorTab, setEditorTab] = useState<'DATA' | 'CATEGORIES' | 'MODES' | 'PRODUCTS' | 'ACCESS'>('DATA');
  const [kitchenProducts, setKitchenProducts] = useState<KitchenProduct[]>([]);
  const [kitchenLoading, setKitchenLoading] = useState(false);
  const [kitchenLoaded, setKitchenLoaded] = useState(false);
  const [kitchenSaving, setKitchenSaving] = useState(false);
  const [kitchenSearch, setKitchenSearch] = useState('');
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [categoryAccess, setCategoryAccess] = useState<UserCategory[]>([]);
  const [categorySaving, setCategorySaving] = useState(false);
  const [modeLoading, setModeLoading] = useState(false);
  const [modeAccess, setModeAccess] = useState<UserOrderMode[]>([]);
  const [defaultModeId, setDefaultModeId] = useState<number | null>(null);
  const [modeSaving, setModeSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const editingUser = users.find((user) => user.id === editingId) ?? null;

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

  const reset = () => { setEditingId(null); setForm(emptyForm); setEditorTab('DATA'); setDeleteConfirmOpen(false); };

  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch(editingId ? `/api/admin/users/${editingId}` : '/api/admin/users', {
        method: editingId ? 'PUT' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, name: form.name.trim(), pinCode: form.pinCode || undefined, is_active: editingUser?.is_active ?? form.is_active }),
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
    setDeleting(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, { method: 'DELETE', headers });
      const data = response.status === 204 ? null : await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data?.error || 'Cancellazione non riuscita.');
      }
      if (editingId === user.id) reset();
      setDeleteConfirmOpen(false); await load(); setNotice('Utente cancellato.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setDeleting(false); }
  };

  const toggleActive = async (user: UserRecord) => {
    setStatusSaving(true); setError(''); setNotice('');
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
      if (editingId === user.id) setForm((current) => ({ ...current, is_active: !user.is_active }));
      await load(); setNotice(user.is_active ? 'Utente disattivato.' : 'Utente riattivato.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setStatusSaving(false); }
  };

  const openCategories = async (user: UserRecord) => {
    if (!eventId) { setError('Seleziona prima una sagra dalla sezione Sagre.'); return; }
    setError(''); setCategoryLoading(true); setCategoryAccess([]);
    try {
      const response = await fetch(`/api/admin/users/${user.id}/categories?eventId=${eventId}`, { headers });
      const data = await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data.error || 'Impossibile caricare le categorie.');
      setCategoryAccess(data.categories || []);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setCategoryLoading(false); }
  };

  const saveCategories = async () => {
    if (!editingUser || !eventId) return;
    setCategorySaving(true); setError('');
    try {
      const enabledCategoryIds = categoryAccess.filter((category) => category.is_enabled).map((category) => category.id);
      const restricted = enabledCategoryIds.length !== categoryAccess.length;
      const response = await fetch(`/api/admin/users/${editingUser.id}/categories?eventId=${eventId}`, {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ restricted, enabledCategoryIds }),
      });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Salvataggio categorie non riuscito.');
      setNotice(`Categorie aggiornate per ${editingUser.name} · ${eventName}.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setCategorySaving(false); }
  };

  const openOrderModes = async (user: UserRecord) => {
    if (!eventId) { setError('Seleziona prima una sagra dalla sezione Sagre.'); return; }
    setError(''); setModeLoading(true); setModeAccess([]); setDefaultModeId(null);
    try {
      const response = await fetch(`/api/admin/users/${user.id}/order-modes?eventId=${eventId}`, { headers });
      const data = await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data.error || 'Impossibile caricare le modalità.');
      const modes: UserOrderMode[] = data.modes || [];
      setModeAccess(modes);
      setDefaultModeId(modes.find((mode) => mode.is_default)?.id ?? modes.find((mode) => mode.is_enabled)?.id ?? null);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setModeLoading(false); }
  };

  const saveOrderModes = async () => {
    if (!editingUser || !eventId) return;
    const enabledModeIds = modeAccess.filter((mode) => mode.is_active && mode.is_enabled).map((mode) => mode.id);
    if (!enabledModeIds.length || defaultModeId === null || !enabledModeIds.includes(defaultModeId)) { setError('Abilita almeno una modalità e seleziona quella predefinita.'); return; }
    setModeSaving(true); setError('');
    try {
      const response = await fetch(`/api/admin/users/${editingUser.id}/order-modes?eventId=${eventId}`, {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabledModeIds, defaultModeId }),
      });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Salvataggio modalità non riuscito.');
      setNotice(`Modalità aggiornate per ${editingUser.name} · ${eventName}.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setModeSaving(false); }
  };

  const edit = (user: UserRecord) => {
    setEditingId(user.id);
    setForm({ name: user.name, pinCode: '', role: user.role, is_active: user.is_active, cash_change_enabled: user.cash_change_enabled });
    setEditorTab('DATA'); setDeleteConfirmOpen(false); setError(''); setNotice('');
    setCategoryAccess([]); setModeAccess([]); setDefaultModeId(null);
    setKitchenProducts([]); setKitchenSearch(''); setKitchenLoaded(false);
    if (user.role === 'OPERATOR') { void openCategories(user); void openOrderModes(user); }
  };

  const openKitchenProducts = async (user: UserRecord) => {
    if (!eventId) return;
    setKitchenLoading(true); setKitchenLoaded(false); setError('');
    try {
      const response = await fetch(`/api/admin/users/${user.id}/kitchen-products?eventId=${eventId}`, { headers });
      const data = await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data.error || 'Impossibile caricare gli articoli.');
      setKitchenProducts(data.products);
      setKitchenLoaded(true);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setKitchenLoading(false); }
  };

  const saveKitchenProducts = async () => {
    if (!editingUser || !eventId) return;
    setKitchenSaving(true); setError('');
    try {
      const response = await fetch(`/api/admin/users/${editingUser.id}/kitchen-products?eventId=${eventId}`, { method:'PUT', headers:{ ...headers, 'Content-Type':'application/json' }, body:JSON.stringify({ productIds:kitchenProducts.filter((product) => product.is_enabled).map((product) => product.id) }) });
      const data = await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data.error || 'Salvataggio articoli non riuscito.');
      setNotice(`Articoli aggiornati per ${editingUser.name} · ${eventName}.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setKitchenSaving(false); }
  };

  const userFields = (editing: boolean) => <>
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <label className="text-sm font-semibold text-slate-700">Nome<input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <label className="text-sm font-semibold text-slate-700">{editing ? 'Nuovo PIN (opzionale)' : 'PIN a 4 cifre'}<input required={!editing} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder={editing ? 'Lascia vuoto per mantenerlo' : 'es. 1234'} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <label className="text-sm font-semibold text-slate-700">Tipologia<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role, cash_change_enabled: e.target.value === 'OPERATOR' ? form.cash_change_enabled : false })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">{Object.entries(roleLabels).map(([role, label]) => <option key={role} value={role}>{label}</option>)}</select></label>
      {form.role === 'OPERATOR' && <label className="md:col-span-2 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700"><input type="checkbox" checked={form.cash_change_enabled} onChange={(e) => setForm({ ...form, cash_change_enabled: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0"/><span><strong className="block">Aiuto per il calcolo del resto</strong><span>Con pagamento in contanti, prima della stampa l’operatore inserisce quanto ha ricevuto e vede il resto da consegnare.</span></span></label>}
      {!editing && <label className="flex items-center gap-2 self-end rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-5 w-5"/> Accesso attivo</label>}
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
                <button type="button" onClick={() => edit(user)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold flex items-center gap-2"><Edit3 size={16}/> Modifica</button>
              </article>
            ))}
          </div>
        )}
      </section>
      {editingId && editingUser && <AdminEditDialog title={`Modifica utente · ${editingUser.name}`} saving={saving || categorySaving || modeSaving || kitchenSaving || statusSaving || deleting} onClose={reset} onSubmit={(event) => {
        event.preventDefault();
        if (editorTab === 'DATA') void save(event);
        else if (editorTab === 'CATEGORIES') void saveCategories();
        else if (editorTab === 'MODES') void saveOrderModes();
        else if (editorTab === 'PRODUCTS') void saveKitchenProducts();
      }} saveLabel={editorTab === 'DATA' ? 'Salva dati' : editorTab === 'CATEGORIES' ? 'Salva categorie' : editorTab === 'PRODUCTS' ? 'Salva articoli' : 'Salva modalità'} showSaveButton={editorTab !== 'ACCESS'} saveDisabled={editorTab === 'PRODUCTS' ? !eventId || kitchenLoading || !kitchenLoaded : editorTab === 'CATEGORIES' ? !eventId || categoryLoading : editorTab === 'MODES' ? !eventId || modeLoading || modeAccess.filter((mode) => mode.is_active && mode.is_enabled).length === 0 || defaultModeId === null : false} maxWidthClass="max-w-3xl">
        <nav className="flex gap-2 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Schede utente">
          {(editingUser.role === 'ADMIN'
            ? [['DATA', 'Dati'], ['ACCESS', 'Accesso']] as const
            : editingUser.role === 'KITCHEN' ? [['DATA', 'Dati'], ['PRODUCTS', 'Articoli'], ['ACCESS', 'Attiva / disattiva']] as const
            : [['DATA', 'Dati'], ['CATEGORIES', 'Categorie'], ['MODES', 'Modalità'], ['ACCESS', 'Attiva / disattiva']] as const
          ).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={editorTab === key} onClick={() => {
            setEditorTab(key); setError(''); setNotice('');
            if (key === 'CATEGORIES') void openCategories(editingUser);
            if (key === 'MODES') void openOrderModes(editingUser);
            if (key === 'PRODUCTS') void openKitchenProducts(editingUser);
          }} className={`shrink-0 border-b-2 px-3 py-2.5 text-sm font-bold ${editorTab === key ? 'border-blue-700 text-blue-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{label}</button>)}
        </nav>
        {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{notice}</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}

        {editorTab === 'DATA' && <section className="space-y-3"><h3 className="font-bold">Dati utente e PIN</h3>{userFields(true)}</section>}

        {editorTab === 'PRODUCTS' && <section className="space-y-3"><div><h3 className="font-bold">Articoli assegnati alla cucina</h3><p className="text-sm text-slate-500">Edizione: {eventName}. La coda è condivisa con gli altri utenti assegnati agli stessi articoli.</p></div>
          {!eventId ? <p>Seleziona prima una sagra dalla sezione Sagre.</p> : kitchenLoading ? <p>Caricamento articoli…</p> : <><input aria-label="Cerca articolo" placeholder="Cerca articolo o categoria" value={kitchenSearch} onChange={(e) => setKitchenSearch(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2.5"/><div className="max-h-[45vh] space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-3">{kitchenProducts.filter((product) => `${product.name} ${product.category_name}`.toLocaleLowerCase('it').includes(kitchenSearch.toLocaleLowerCase('it'))).map((product) => <label key={product.id} className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50"><input type="checkbox" checked={product.is_enabled} onChange={(e) => { const checked = e.target.checked; setKitchenProducts((items) => items.map((item) => item.id === product.id ? { ...item, is_enabled:checked } : item)); }} className="h-5 w-5"/><span>{product.name} · {product.category_name}{!product.is_active ? ' · nascosto' : ''}</span></label>)}</div></>}
        </section>}

        {editorTab === 'CATEGORIES' && <section className="space-y-4">
          <div><h3 className="font-bold">Categorie abilitate</h3><p className="mt-1 text-sm text-slate-500">Edizione: {eventName}. Se tutte le categorie sono selezionate, saranno incluse anche quelle aggiunte in seguito.</p></div>
          {!eventId ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Seleziona prima una sagra dalla sezione Sagre.</p> : categoryLoading ? <p className="text-sm text-slate-500">Caricamento categorie…</p> : <div className="max-h-[45vh] space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
            {categoryAccess.length ? categoryAccess.map((category) => <label key={category.id} className="flex cursor-pointer items-center gap-3 rounded-lg p-2 hover:bg-slate-50"><input type="checkbox" checked={category.is_enabled} onChange={(event) => setCategoryAccess((current) => current.map((item) => item.id === category.id ? { ...item, is_enabled: event.target.checked } : item))} className="h-5 w-5"/><span className="font-medium">{category.name}</span></label>) : <p className="p-2 text-sm text-slate-500">Nessuna categoria configurata per questa sagra.</p>}
          </div>}
        </section>}

        {editorTab === 'MODES' && <section className="space-y-4">
          <div><h3 className="font-bold">Modalità d’ordine</h3><p className="mt-1 text-sm text-slate-500">Edizione: {eventName}. Seleziona i flussi utilizzabili e imposta quello predefinito.</p></div>
          {!eventId ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Seleziona prima una sagra dalla sezione Sagre.</p> : modeLoading ? <p className="text-sm text-slate-500">Caricamento modalità…</p> : <div className="max-h-[45vh] space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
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
          </div>}
        </section>}

        {editorTab === 'ACCESS' && <section className="space-y-4">
          <div><h3 className="font-bold">Stato dell’accesso</h3><p className="mt-1 text-sm text-slate-500">L’utente è attualmente <strong>{editingUser.is_active ? 'attivo' : 'disattivato'}</strong>.</p></div>
          <button type="button" disabled={editingUser.id === currentUserId || statusSaving || deleting} onClick={() => void toggleActive(editingUser)} className={`rounded-lg px-4 py-2.5 font-bold disabled:opacity-50 ${editingUser.is_active ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>{statusSaving ? 'Aggiornamento…' : editingUser.is_active ? 'Disattiva accesso' : 'Riattiva accesso'}</button>
          {editingUser.id === currentUserId && <p className="text-sm text-slate-500">Non puoi disattivare o cancellare l’utente con cui hai effettuato l’accesso.</p>}
          <div className="border-t border-slate-200 pt-4"><button type="button" disabled={editingUser.id === currentUserId || deleting || statusSaving} onClick={() => { setDeleteConfirmOpen(true); setError(''); }} className="flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 font-bold text-red-700 disabled:opacity-50"><Trash2 size={17}/> Elimina utente</button></div>
          {deleteConfirmOpen && <div role="alertdialog" aria-label="Conferma eliminazione utente" className="rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="font-bold text-red-900">Eliminare definitivamente {editingUser.name}?</p><p className="mt-1 text-sm text-red-800">L’operazione può essere impedita se l’utente è collegato a ordini.</p>
            <div className="mt-4 flex justify-end gap-2"><button type="button" disabled={deleting} onClick={() => setDeleteConfirmOpen(false)} className="rounded-lg border border-red-200 bg-white px-4 py-2 font-semibold">Annulla</button><button type="button" disabled={deleting} onClick={() => void remove(editingUser)} className="rounded-lg bg-red-700 px-4 py-2 font-bold text-white disabled:opacity-50">{deleting ? 'Eliminazione…' : 'Conferma eliminazione'}</button></div>
          </div>}
        </section>}
      </AdminEditDialog>}
    </main>
  );
}
