import { useEffect, useMemo, useState } from 'react';
import { Archive, Check, Edit3, Search, X } from 'lucide-react';

interface Category { id: number; name: string; }
interface Department { id: number; name: string; printer_id: number; printer_name: string; printer_ip: string; printer_port: number; print_covers: boolean; is_active: boolean; }
interface Printer { id: number; name: string; is_active: boolean; }
interface ProductVariation { id: number; name: string; is_active: boolean; }
interface VariationForm { id?: number; name: string; is_active: boolean; }
interface ProductRecord {
  id: number; name: string; price: string | number; category_id: number; department_id: number;
  track_stock: boolean; stock_qty: number; variations: ProductVariation[]; is_active: boolean;
}
const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const parseCsv = (text: string): string[][] => {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) { if (char === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some((v) => v !== '')) rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
};
const downloadCsv = (filename: string, rows: unknown[][]) => {
  const blob = new Blob(['\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
};
interface FormState {
  name: string; price: string; category_id: string; department_id: string;
  track_stock: boolean; stock_qty: string; variations: VariationForm[]; is_active: boolean;
}
interface DepartmentForm {
  name: string; printer_id: string; print_covers: boolean;
}
const emptyForm: FormState = {
  name: '', price: '', category_id: '', department_id: '', track_stock: false,
  stock_qty: '0', variations: [], is_active: true,
};
const emptyDepartment: DepartmentForm = { name: '', printer_id: '', print_covers: false };

export function AdminProductsView({ token, onAuthExpired }: { token: string; onAuthExpired: () => void }) {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [section, setSection] = useState<'REPARTI' | 'NUOVO' | 'LISTINO'>('LISTINO');
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [departmentForm, setDepartmentForm] = useState<DepartmentForm>(emptyDepartment);
  const [editingDepartmentId, setEditingDepartmentId] = useState<number | null>(null);
  const [departmentSaving, setDepartmentSaving] = useState(false);
  const [departmentError, setDepartmentError] = useState('');
  const [departmentNotice, setDepartmentNotice] = useState('');
  const [search, setSearch] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [csvNotice, setCsvNotice] = useState('');
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/menu', { headers });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data.error || 'Impossibile caricare il menu.');
      }
      setProducts(data.products);
      setCategories(data.categories);
      setDepartments(data.departments);
      setPrinters(data.printers ?? []);
      setError('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, [headers]);

  const startEdit = (product: ProductRecord) => {
    setSection('NUOVO');
    setEditingId(product.id);
    setForm({
      name: product.name, price: String(product.price), category_id: String(product.category_id),
      department_id: String(product.department_id), track_stock: product.track_stock,
      stock_qty: String(product.stock_qty), variations: (product.variations ?? []).map((variation) => ({ ...variation })), is_active: product.is_active,
    });
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const resetForm = () => { setEditingId(null); setForm(emptyForm); setSection('LISTINO'); };

  const editDepartment = (department: Department) => {
    setEditingDepartmentId(department.id);
    setDepartmentForm({
      name: department.name, printer_id: String(department.printer_id), print_covers: department.print_covers,
    });
    setDepartmentError(''); setDepartmentNotice('');
  };

  const resetDepartment = () => { setEditingDepartmentId(null); setDepartmentForm(emptyDepartment); };

  const saveDepartment = async (event: React.FormEvent) => {
    event.preventDefault(); setDepartmentSaving(true); setDepartmentError(''); setDepartmentNotice('');
    try {
      const response = await fetch(editingDepartmentId ? `/api/admin/departments/${editingDepartmentId}` : '/api/admin/departments', {
        method: editingDepartmentId ? 'PUT' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...departmentForm, name: departmentForm.name.trim(), printer_id: Number(departmentForm.printer_id) }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data.error || 'Salvataggio reparto non riuscito.');
      }
      resetDepartment(); await load(); setDepartmentNotice(editingDepartmentId ? 'Reparto aggiornato.' : 'Reparto creato.');
    } catch (err) { setDepartmentError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setDepartmentSaving(false); }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true); setError('');
    const payload = {
      ...form, name: form.name.trim(), price: Number(form.price), category_id: Number(form.category_id),
      department_id: Number(form.department_id), stock_qty: form.track_stock ? Number(form.stock_qty) : 0,
      variations: form.variations.filter((variation) => variation.name.trim()).map((variation) => ({ ...variation, name: variation.name.trim() })),
    };
    try {
      const response = await fetch(editingId ? `/api/admin/products/${editingId}` : '/api/admin/products', {
        method: editingId ? 'PUT' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data.error || 'Salvataggio non riuscito.');
      }
      resetForm(); await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setSaving(false); }
  };

  const toggleActive = async (product: ProductRecord) => {
    setError('');
    try {
      const response = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...product, price: Number(product.price), is_active: !product.is_active }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data.error || 'Aggiornamento non riuscito.');
      }
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Errore di connessione.'); }
  };

  const exportPriceList = () => {
    const rows: unknown[][] = [['id_articolo', 'nome', 'prezzo', 'categoria', 'reparto', 'attivo', 'gestisci_giacenza', 'giacenza', 'variazioni_json']];
    products.forEach((p) => rows.push([p.id, p.name, Number(p.price).toFixed(2), categories.find((c) => c.id === p.category_id)?.name ?? '', departments.find((d) => d.id === p.department_id)?.name ?? '', p.is_active, p.track_stock, p.stock_qty, JSON.stringify(p.variations.map(({ name, is_active }) => ({ name, is_active })))]));
    downloadCsv('listino.csv', rows);
  };

  const importPriceList = async (file?: File) => {
    if (!file) return;
    setCsvNotice(''); setError(''); setSaving(true);
    try {
      const rows = parseCsv(await file.text());
      if (!rows.length) throw new Error('Il file CSV è vuoto.');
      const csvHeaders = rows[0].map((h) => h.trim().toLocaleLowerCase('it'));
      const index = (name: string) => csvHeaders.indexOf(name);
      for (const required of ['nome', 'prezzo', 'categoria', 'reparto']) if (index(required) < 0) throw new Error(`Colonna obbligatoria mancante: ${required}.`);
      let imported = 0;
      for (const row of rows.slice(1)) {
        const get = (key: string) => row[index(key)] ?? '';
        const category = categories.find((c) => c.name.toLocaleLowerCase('it') === get('categoria').trim().toLocaleLowerCase('it'));
        const department = departments.find((d) => d.name.toLocaleLowerCase('it') === get('reparto').trim().toLocaleLowerCase('it'));
        if (!category || !department) throw new Error(`Categoria o reparto non trovato per l'articolo "${get('nome')}".`);
        const sameName = (p: ProductRecord) => p.name.toLocaleLowerCase('it') === get('nome').trim().toLocaleLowerCase('it') && p.category_id === category.id;
        const prior = products.find((p) => p.id === Number(get('id_articolo')) && sameName(p)) ?? products.find(sameName);
        let variations: { id?: number; name: string; is_active: boolean }[] = [];
        if (get('variazioni_json')) {
          const parsed = JSON.parse(get('variazioni_json')) as { name: string; is_active?: boolean }[];
          variations = parsed.map((v) => ({ id: prior?.variations.find((old) => old.name.toLocaleLowerCase('it') === v.name.toLocaleLowerCase('it'))?.id, name: v.name, is_active: v.is_active !== false }));
        }
        const payload = { name: get('nome').trim(), price: Number(get('prezzo').replace(',', '.')), category_id: category.id, department_id: department.id, track_stock: ['true', '1', 'si', 'sì'].includes(get('gestisci_giacenza').trim().toLocaleLowerCase('it')), stock_qty: Number(get('giacenza') || 0), is_active: !['false', '0', 'no'].includes(get('attivo').trim().toLocaleLowerCase('it')), variations };
        if (!payload.name || !Number.isFinite(payload.price) || payload.price < 0 || !Number.isInteger(payload.stock_qty) || payload.stock_qty < 0) throw new Error(`Dati non validi per l'articolo "${get('nome')}".`);
        const response = await fetch(prior ? `/api/admin/products/${prior.id}` : '/api/admin/products', { method: prior ? 'PUT' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Importazione non riuscita per ${payload.name}.`);
        imported++;
      }
      await load(); setCsvNotice(`Importati ${imported} articoli.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Import CSV non riuscito.'); }
    finally { setSaving(false); }
  };

  const exportDepartments = () => downloadCsv('reparti.csv', [
    ['id_reparto', 'nome', 'stampante', 'ip_stampante', 'porta', 'stampa_coperti', 'attivo'],
    ...departments.map((d) => [d.id, d.name, d.printer_name, d.printer_ip, d.printer_port, d.print_covers, d.is_active]),
  ]);
  const exportCategories = () => downloadCsv('categorie.csv', [
    ['id_categoria', 'nome', 'colore', 'ordine', 'categoria_bevande'],
    ...categories.map((c: Category & { color_hex?: string; sort_order?: number; is_beverage?: boolean }) => [c.id, c.name, c.color_hex ?? '', c.sort_order ?? '', c.is_beverage ?? false]),
  ]);

  const shownProducts = products.filter((p) => (showHidden || p.is_active) && p.name.toLocaleLowerCase('it').includes(search.toLocaleLowerCase('it')));

  return (
    <main className="p-4 max-w-6xl mx-auto w-full space-y-5">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900">Gestione articoli</h2>
        <p className="text-slate-500">Modifica il listino, le giacenze e le variazioni selezionabili nel carrello.</p>
      </div>

      <nav aria-label="Sezioni gestione articoli" className="flex gap-2 overflow-x-auto border-b border-slate-200">
        {[
          { id: 'REPARTI', label: 'Reparti' },
          { id: 'NUOVO', label: 'Nuovo articolo' },
          { id: 'LISTINO', label: 'Listino' },
        ].map((item) => (
          <button key={item.id} type="button" onClick={() => {
            if (item.id === 'NUOVO') { setEditingId(null); setForm(emptyForm); }
            setSection(item.id as typeof section);
          }} className={`shrink-0 border-b-2 px-4 py-3 font-semibold ${section === item.id ? 'border-blue-700 text-blue-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
            {item.label}
          </button>
        ))}
      </nav>

      {section === 'REPARTI' && <section className="space-y-4">
        <form onSubmit={saveDepartment} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 md:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-lg">{editingDepartmentId ? 'Modifica reparto' : 'Nuovo reparto'}</h3>
            {editingDepartmentId && <button type="button" onClick={resetDepartment} className="text-slate-500 flex items-center gap-1"><X size={18}/> Annulla</button>}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="text-sm font-semibold text-slate-700">Nome reparto
              <input required maxLength={50} value={departmentForm.name} onChange={(e) => setDepartmentForm({ ...departmentForm, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" />
            </label>
            <label className="text-sm font-semibold text-slate-700">Stampante associata
              <select required value={departmentForm.printer_id} onChange={(e) => setDepartmentForm({ ...departmentForm, printer_id: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">
                <option value="">Seleziona stampante</option>{printers.map((printer) => <option key={printer.id} value={printer.id}>{printer.name}{printer.is_active ? '' : ' (inattiva)'}</option>)}
              </select>
            </label>
            <div className="flex flex-col justify-end gap-2 rounded-lg bg-slate-50 p-3 text-sm font-medium text-slate-700">
              <label className="flex items-center gap-2"><input type="checkbox" checked={departmentForm.print_covers} onChange={(e) => setDepartmentForm({ ...departmentForm, print_covers: e.target.checked })} className="h-5 w-5"/> Stampa coperti</label>
            </div>
          </div>
          {departmentError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{departmentError}</p>}
          {departmentNotice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{departmentNotice}</p>}
          <button disabled={departmentSaving} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{departmentSaving ? 'Salvataggio…' : editingDepartmentId ? 'Salva reparto' : 'Crea reparto'}</button>
        </form>
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold text-lg">Reparti configurati ({departments.length})</h3><div className="flex gap-2"><button type="button" onClick={exportCategories} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Esporta categorie</button><button type="button" onClick={exportDepartments} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Esporta reparti CSV</button></div></div>
          {departments.length === 0 ? <p className="p-5 text-slate-500">Nessun reparto configurato.</p> : <div className="divide-y divide-slate-100">
            {departments.map((department) => <article key={department.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
              <div><p className="font-bold text-slate-900">{department.name}</p><p className="text-sm text-slate-500">{department.printer_name} · {department.printer_ip}:{department.printer_port} · {department.print_covers ? 'Stampa coperti' : 'Senza coperti'}</p></div>
              <button type="button" onClick={() => editDepartment(department)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold flex items-center gap-2"><Edit3 size={16}/> Modifica</button>
            </article>)}
          </div>}
        </section>
      </section>}

      {section === 'NUOVO' && <form onSubmit={save} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 md:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-lg">{editingId ? 'Modifica articolo' : 'Nuovo articolo'}</h3>
          {editingId && <button type="button" onClick={resetForm} className="text-slate-500 flex items-center gap-1"><X size={18}/> Annulla</button>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="text-sm font-semibold text-slate-700">Nome articolo
            <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" />
          </label>
          <label className="text-sm font-semibold text-slate-700">Prezzo (€)
            <input required type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" />
          </label>
          <label className="text-sm font-semibold text-slate-700">Categoria
            <select required value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">
              <option value="">Seleziona categoria</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">Reparto di preparazione
            <select required value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">
              <option value="">Seleziona reparto</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 self-end rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700">
            <input type="checkbox" checked={form.track_stock} onChange={(e) => setForm({ ...form, track_stock: e.target.checked })} className="h-5 w-5" /> Gestisci giacenza
          </label>
          {form.track_stock && <label className="text-sm font-semibold text-slate-700">Porzioni disponibili
            <input required type="number" min="0" step="1" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" />
          </label>}
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-slate-700">Variazioni dell’articolo</legend>
          {form.variations.map((variation, index) => (
            <div key={variation.id ?? `new-${index}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
              <input aria-label={`Nome variazione ${index + 1}`} maxLength={150} value={variation.name} onChange={(e) => setForm({ ...form, variations: form.variations.map((item, i) => i === index ? { ...item, name: e.target.value } : item) })} placeholder="es. Fuori frigo" className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white p-2.5 text-base" />
              <label className="flex items-center gap-2 px-2 text-sm font-medium"><input type="checkbox" checked={variation.is_active} onChange={(e) => setForm({ ...form, variations: form.variations.map((item, i) => i === index ? { ...item, is_active: e.target.checked } : item) })} className="h-5 w-5"/> Attiva</label>
              <button type="button" aria-label="Rimuovi variazione" onClick={() => setForm({ ...form, variations: form.variations.filter((_, i) => i !== index) })} className="rounded-lg p-2 text-red-700 hover:bg-red-50"><X size={18}/></button>
            </div>
          ))}
          <button type="button" onClick={() => setForm({ ...form, variations: [...form.variations, { name: '', is_active: true }] })} className="rounded-lg border border-blue-300 px-3 py-2 font-semibold text-blue-800">+ Aggiungi variazione</button>
        </fieldset>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-5 w-5" /> Articolo visibile nel menu
        </label>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        <button disabled={saving || !categories.length || !departments.length} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50 flex items-center gap-2">
          <Check size={18}/>{saving ? 'Salvataggio…' : editingId ? 'Salva modifiche' : 'Crea articolo'}
        </button>
      </form>}

      {section === 'LISTINO' && <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between border-b border-slate-100">
          <h3 className="font-bold text-lg">Listino ({shownProducts.length})</h3>
          <div className="flex flex-col sm:flex-row gap-3">
            <button type="button" onClick={exportPriceList} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Esporta CSV</button>
            <label className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white cursor-pointer text-center">Importa CSV<input type="file" accept=".csv,text/csv" className="hidden" disabled={saving} onChange={(e) => { void importPriceList(e.target.files?.[0]); e.currentTarget.value = ''; }}/></label>
            <label className="relative"><Search size={18} className="absolute left-3 top-3 text-slate-400"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cerca articolo" className="rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-base"/></label>
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} className="h-5 w-5"/> Mostra nascosti</label>
          </div>
        </div>
        {csvNotice && <p role="status" className="p-3 text-sm font-semibold text-emerald-800 bg-emerald-50">{csvNotice}</p>}
        {error && <p role="alert" className="p-3 text-sm font-semibold text-red-700 bg-red-50">{error}</p>}
        {loading ? <p className="p-5 text-slate-500">Caricamento menu…</p> : shownProducts.length === 0 ? <p className="p-5 text-slate-500">Nessun articolo da mostrare.</p> : (
          <div className="divide-y divide-slate-100">
            {shownProducts.map((product) => (
              <div key={product.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><span className="font-bold text-slate-900">{product.name}</span>{!product.is_active && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500">Nascosto</span>}</div>
                  <p className="text-sm text-slate-500">{categories.find((c) => c.id === product.category_id)?.name ?? 'Categoria'} · {departments.find((d) => d.id === product.department_id)?.name ?? 'Reparto'} · € {Number(product.price).toFixed(2)}{product.track_stock ? ` · Giacenza: ${product.stock_qty}` : ''}</p>
                  {product.variations?.length > 0 && <p className="text-xs text-slate-400 mt-1">Variazioni: {product.variations.map((variation) => `${variation.name}${variation.is_active ? '' : ' (inattiva)'}`).join(', ')}</p>}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button type="button" onClick={() => startEdit(product)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold flex items-center gap-2"><Edit3 size={16}/> Modifica</button>
                  <button type="button" onClick={() => void toggleActive(product)} className={`rounded-lg px-3 py-2 font-semibold flex items-center gap-2 ${product.is_active ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}><Archive size={16}/>{product.is_active ? 'Nascondi' : 'Riattiva'}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>}
      {categories.length === 0 || departments.length === 0 ? <p className="text-sm text-amber-800 bg-amber-50 p-3 rounded-lg">Per creare articoli servono almeno una categoria e un reparto attivo.</p> : null}
    </main>
  );
}
