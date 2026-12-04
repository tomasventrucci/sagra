import { useEffect, useMemo, useState } from 'react';
import { Check, Edit3, Trash2, UserRound, X } from 'lucide-react';

type Role = 'ADMIN' | 'OPERATOR' | 'KITCHEN';
interface UserRecord { id: number; name: string; role: Role; is_active: boolean; created_at: string; }
interface UserForm { name: string; pinCode: string; role: Role; is_active: boolean; }
const emptyForm: UserForm = { name: '', pinCode: '', role: 'OPERATOR', is_active: true };
const roleLabels: Record<Role, string> = { ADMIN: 'Amministratore', OPERATOR: 'Operatore', KITCHEN: 'Reparto / Cucina' };

export function AdminUsersView({ token, currentUserId, onAuthExpired }: { token: string; currentUserId: number; onAuthExpired: () => void }) {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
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

  return (
    <main className="p-4 md:p-6 max-w-6xl mx-auto w-full space-y-5">
      <header>
        <h2 className="text-2xl font-extrabold text-slate-900">Gestione utenti</h2>
        <p className="text-slate-500">Crea gli accessi, assegna il ruolo e imposta o modifica il PIN a 4 cifre.</p>
      </header>

      <form onSubmit={save} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 md:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-lg">{editingId ? 'Modifica utente' : 'Nuovo utente'}</h3>
          {editingId && <button type="button" onClick={reset} className="text-slate-500 flex items-center gap-1"><X size={18}/> Annulla</button>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="text-sm font-semibold text-slate-700">Nome
            <input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" />
          </label>
          <label className="text-sm font-semibold text-slate-700">{editingId ? 'Nuovo PIN (opzionale)' : 'PIN a 4 cifre'}
            <input required={!editingId} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder={editingId ? 'Lascia vuoto per mantenerlo' : 'es. 1234'} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" />
          </label>
          <label className="text-sm font-semibold text-slate-700">Tipologia
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">
              {Object.entries(roleLabels).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 self-end rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-5 w-5"/> Accesso attivo
          </label>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{notice}</p>}
        <button disabled={saving} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50 flex items-center gap-2">
          <Check size={18}/>{saving ? 'Salvataggio…' : editingId ? 'Salva modifiche' : 'Crea utente'}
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
                  <button type="button" onClick={() => edit(user)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold flex items-center gap-2"><Edit3 size={16}/> Modifica</button>
                  <button type="button" onClick={() => void toggleActive(user)} disabled={user.id === currentUserId} className={`rounded-lg px-3 py-2 font-semibold disabled:opacity-40 ${user.is_active ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>{user.is_active ? 'Disattiva' : 'Riattiva'}</button>
                  <button type="button" onClick={() => void remove(user)} disabled={user.id === currentUserId} className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-800 flex items-center gap-2 disabled:opacity-40"><Trash2 size={16}/> Cancella</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
