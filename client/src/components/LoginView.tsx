import { useEffect, useState } from 'react';
import { Lock, User, Delete, ShieldCheck, Monitor, TabletSmartphone } from 'lucide-react';
import { useOrderStore, type UserRole } from '../store/useOrderStore';
import { ConfirmationDialog } from './MessageDialog';

interface UserProfile {
  id: number;
  name: string;
  role: UserRole;
}

export function LoginView() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [conflict, setConflict] = useState<{ userId: number; pin: string } | null>(null);

  const loginUser = useOrderStore((s) => s.loginUser);
  const displayMode = useOrderStore((s) => s.displayMode);
  const setDisplayMode = useOrderStore((s) => s.setDisplayMode);

  useEffect(() => {
    fetch('/api/users')
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Errore server DB');
        if (Array.isArray(data)) {
          setUsers(data);
          if (data.length > 0) setSelectedUser(data[0]);
        }
      })
      .catch((err) => setError(`Errore database: ${err.message}`));
  }, []);

  const attemptLogin = async (userId: number, attemptedPin: string, replaceSession = false) => {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, pin: attemptedPin, replaceSession }),
      });
      const data = await res.json();
      if (res.status === 409 && data.code === 'SESSION_ACTIVE') { setConflict({ userId, pin: attemptedPin }); return; }
      if (!res.ok) { setError(data.error || 'PIN non valido'); setPin(''); return; }
      setConflict(null);
      loginUser(data.user.id, data.user.name, data.user.role, data.token, data.user.cash_change_enabled === true, data.user.font_scale ?? 100, data.draftSyncWarning === true);
    } catch { setError('Errore di connessione al server.'); setPin(''); }
    finally { setLoading(false); }
  };

  const handleDigit = async (digit: string) => {
    if (!selectedUser || loading || pin.length >= 4) return;
    setError('');
    const nextPin = pin + digit;
    setPin(nextPin);

    // Invio automatico al raggiungimento della 4ª cifra
    if (nextPin.length === 4) {
      await attemptLogin(selectedUser.id, nextPin);
    }
  };

  const handleBackspace = () => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      {conflict && <ConfirmationDialog title="Utente già connesso" message="Questo utente è già connesso. Vuoi scollegare la sessione precedente e accedere qui?" cancelLabel="Annulla" confirmLabel="Procedi" onCancel={() => { if (!loading) { setConflict(null); setPin(''); } }} onConfirm={() => { if (!loading) void attemptLogin(conflict.userId, conflict.pin, true); }}/>}
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full grid grid-cols-1 md:grid-cols-12 overflow-hidden">
        <div className="md:col-span-12 p-4 pb-0">
          <p className="mb-2 text-sm font-bold text-slate-600">Scegli la visualizzazione di questo dispositivo</p>
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: 'PC' as const, label: 'PC', Icon: Monitor },
              { id: 'MOBILE' as const, label: 'Tablet / smartphone', Icon: TabletSmartphone },
            ]).map(({ id, label, Icon }) => <button key={id} type="button" aria-pressed={displayMode === id} onClick={() => setDisplayMode(id)} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 font-bold transition-colors ${displayMode === id ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><Icon size={19}/>{label}</button>)}
          </div>
        </div>
        {/* SELEZIONE PROFILO */}
        <div className="md:col-span-6 bg-slate-50 p-6 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col">
          <div className="mb-4">
            <h1><img src="/branding/logo-completo.png" alt="SagraSoft" className="mb-2 h-auto w-full max-w-[240px]" /></h1>
            <p className="text-sm text-slate-500">Seleziona il tuo profilo per iniziare</p>
          </div>

          <div className="space-y-2 overflow-y-auto flex-1 max-h-[420px] pr-1">
            {users.map((u) => {
              const isSelected = selectedUser?.id === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setSelectedUser(u);
                    setPin('');
                    setError('');
                  }}
                  className={`w-full p-3.5 rounded-xl border-2 text-left flex items-center justify-between transition-all ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`p-2 rounded-lg ${
                        isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {u.role === 'ADMIN' ? <ShieldCheck size={20} /> : <User size={20} />}
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">{u.name}</p>
                      <p className="text-xs font-semibold text-slate-400">{u.role}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* TASTIERINO NUMERICO PIN */}
        <div className="md:col-span-6 p-6 flex flex-col items-center justify-center">
          <div className="flex items-center gap-2 text-slate-600 font-bold mb-2">
            <Lock size={18} />
            <span>Inserisci PIN per {selectedUser?.name || '...'}</span>
          </div>

          {/* PALLINI PIN */}
          <div className="flex gap-4 my-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`w-5 h-5 rounded-full border-2 transition-all ${
                  pin.length > idx
                    ? 'bg-blue-600 border-blue-600 scale-110'
                    : 'bg-slate-100 border-slate-300'
                }`}
              />
            ))}
          </div>

          {error && (
            <p className="text-red-600 font-bold text-sm mb-3 text-center">{error}</p>
          )}

          {/* GRIGLIA TASTI */}
          <div className="grid grid-cols-3 gap-3 w-full max-w-[280px] mt-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
              <button
                key={num}
                type="button"
                disabled={loading}
                onClick={() => handleDigit(num)}
                className="h-16 rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-blue-600 active:text-white font-extrabold text-2xl text-slate-800 transition-colors"
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError('');
              }}
              className="h-16 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-xs text-slate-500 uppercase"
            >
              Canc
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDigit('0')}
              className="h-16 rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-blue-600 active:text-white font-extrabold text-2xl text-slate-800 transition-colors"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              className="h-16 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
            >
              <Delete size={24} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
