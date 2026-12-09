import { useEffect, useMemo, useState } from 'react';
import { Archive, Check, Edit3, Search, Trash2, X } from 'lucide-react';
import { AdminEditDialog } from './AdminEditDialog';

interface Category { id: number; name: string; color_hex: string; sort_order: number; is_beverage: boolean; }
interface Department { id: number; name: string; printer_id: number; printer_name: string; printer_ip: string; printer_port: number; print_covers: boolean; is_active: boolean; }
interface Printer { id: number; name: string; is_active: boolean; }
interface ProductVariation { id: number; name: string; is_active: boolean; has_price: boolean; price_delta: number; }
interface VariationForm { id?: number; name: string; is_active: boolean; has_price: boolean; price_delta: number | string; }
interface ProductRecord {
  id: number; code: string; import_version: string; name: string; description: string; price: string | number; category_id: number; department_id: number;
  track_stock: boolean; stock_qty: number; variation_required: boolean; variations: ProductVariation[]; is_active: boolean;
}
interface ImportRow { row: number; code: string; expected_version: string | null; name: string; description: string; price: number; categoryName: string; departmentName: string; category_id: number; department_id: number; is_active: boolean; track_stock: boolean; stock_qty: number; variation_required: boolean; variations: any[]; errors: string[]; }
const importAction = (row: ImportRow, products: ProductRecord[]): 'Crea' | 'Aggiorna' | 'Invariato' => {
  const product = products.find((item) => item.code.trim().toUpperCase() === row.code);
  if (!product) return 'Crea';
  const normalizeVariations = (items: Array<{ name: string; is_active: boolean; has_price: boolean; price_delta: number | string }>) => items.map((item) => ({
    name: item.name.trim(), is_active: item.is_active, has_price: item.has_price, price_delta: item.has_price ? Number(item.price_delta) : 0,
  }));
  const same = product.name === row.name && (product.description ?? '') === row.description && Number(product.price) === row.price && product.category_id === row.category_id &&
    product.department_id === row.department_id && product.is_active === row.is_active && product.track_stock === row.track_stock &&
    (!row.track_stock || Number(product.stock_qty) === row.stock_qty) && product.variation_required === row.variation_required &&
    JSON.stringify(normalizeVariations(product.variations)) === JSON.stringify(normalizeVariations(row.variations));
  return same ? 'Invariato' : 'Aggiorna';
};
const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const parseCsv = (text: string, separator = ';', tolerateExcelQuotes = false): string[][] => {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false; let closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
    else if (quoted && char === '"') { quoted = false; closed = true; }
    else if (!quoted && char === '"') {
      if (tolerateExcelQuotes && cell && !closed && (text[i + 1] === separator || i + 1 === text.length)) { closed = true; continue; }
      if (cell || closed) throw new Error('CSV non valido: virgolette inattese.'); quoted = true;
    }
    else if (char === separator && !quoted) { row.push(cell); cell = ''; closed = false; }
    else if ((char === '\n' || char === '\r') && !quoted) { if (char === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some((v) => v !== '')) rows.push(row); row = []; cell = ''; closed = false; }
    else { if (closed) throw new Error('CSV non valido: testo dopo le virgolette.'); cell += char; }
  }
  if (quoted) throw new Error('CSV non valido: virgolette non chiuse.');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
};
const downloadCsv = (filename: string, rows: unknown[][]) => {
  const blob = new Blob(['\ufeff' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
};
interface FormState {
  code: string; name: string; description: string; price: string; category_id: string; department_id: string;
  track_stock: boolean; stock_qty: string; variation_required: boolean; variations: VariationForm[]; is_active: boolean;
}
interface DepartmentForm {
  name: string; printer_id: string; print_covers: boolean;
}
interface CategoryForm { name: string; color_hex: string; sort_order: string; is_beverage: boolean; }
const emptyForm: FormState = {
  code: '', name: '', description: '', price: '', category_id: '', department_id: '', track_stock: false,
  stock_qty: '0', variation_required: false, variations: [], is_active: true,
};
const emptyDepartment: DepartmentForm = { name: '', printer_id: '', print_covers: false };
const emptyCategory: CategoryForm = { name: '', color_hex: '#3B82F6', sort_order: '0', is_beverage: false };

export function AdminProductsView({ token, eventId, eventName, onAuthExpired }: { token: string; eventId: number | null; eventName: string; onAuthExpired: () => void }) {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [section, setSection] = useState<'REPARTI' | 'CATEGORIE' | 'NUOVO' | 'LISTINO'>('LISTINO');
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [departmentForm, setDepartmentForm] = useState<DepartmentForm>(emptyDepartment);
  const [editingDepartmentId, setEditingDepartmentId] = useState<number | null>(null);
  const [departmentSaving, setDepartmentSaving] = useState(false);
  const [departmentError, setDepartmentError] = useState('');
  const [departmentNotice, setDepartmentNotice] = useState('');
  const [categoryForm, setCategoryForm] = useState<CategoryForm>(emptyCategory);
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<Category | null>(null);
  const [categoryDeleting, setCategoryDeleting] = useState(false);
  const [categoryError, setCategoryError] = useState('');
  const [categoryNotice, setCategoryNotice] = useState('');
  const [categorySaving, setCategorySaving] = useState(false);
  const [search, setSearch] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [csvNotice, setCsvNotice] = useState('');
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);
  const eventQuery = eventId ? `?eventId=${eventId}` : '';

  const load = async () => {
    if (!eventId) { setLoading(false); setError('Attiva prima una sagra dalla sezione Sagre.'); return; }
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/menu?eventId=${eventId}`, { headers });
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

  useEffect(() => { void load(); }, [headers, eventId]);
  useEffect(() => { setImportRows([]); }, [eventId]);

  const startEdit = (product: ProductRecord) => {
    setEditingId(product.id);
    setForm({
      code: product.code, name: product.name, description: product.description ?? '', price: String(product.price), category_id: String(product.category_id),
      department_id: String(product.department_id), track_stock: product.track_stock,
      stock_qty: String(product.stock_qty), variation_required: product.variation_required, variations: (product.variations ?? []).map((variation) => ({ ...variation })), is_active: product.is_active,
    });
    setError('');
  };
  const resetForm = () => { setEditingId(null); setForm(emptyForm); setSection('LISTINO'); };

  const editDepartment = (department: Department) => {
    setEditingDepartmentId(department.id);
    setDepartmentForm({
      name: department.name, printer_id: String(department.printer_id), print_covers: department.print_covers,
    });
    setDepartmentError(''); setDepartmentNotice('');
  };

  const resetDepartment = () => { setEditingDepartmentId(null); setDepartmentForm(emptyDepartment); setDepartmentError(''); };

  const saveCategory = async (event: React.FormEvent) => {
    event.preventDefault(); setCategorySaving(true); setCategoryError(''); setCategoryNotice('');
    try {
      const response = await fetch(`${editingCategoryId ? `/api/admin/categories/${editingCategoryId}` : '/api/admin/categories'}${eventQuery}`, {
        method: editingCategoryId ? 'PUT' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...categoryForm, name: categoryForm.name.trim(), sort_order: Number(categoryForm.sort_order) }),
      });
      const data = await response.json();
      if (!response.ok) { if (response.status === 403) onAuthExpired(); throw new Error(data.error || 'Salvataggio categoria non riuscito.'); }
      setEditingCategoryId(null); setCategoryForm(emptyCategory); await load(); setCategoryNotice('Categoria salvata.');
    } catch (e) { setCategoryError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setCategorySaving(false); }
  };

  const deleteCategory = async () => {
    if (!deleteCategoryTarget) return;
    setCategoryDeleting(true); setCategoryError(''); setCategoryNotice('');
    try {
      const response = await fetch(`/api/admin/categories/${deleteCategoryTarget.id}${eventQuery}`, { method: 'DELETE', headers });
      const data = response.status === 204 ? null : await response.json();
      if (response.status === 403) onAuthExpired();
      if (!response.ok) throw new Error(data?.error || 'Eliminazione categoria non riuscita.');
      setDeleteCategoryTarget(null); await load(); setCategoryNotice('Categoria eliminata.');
    } catch (e) { setCategoryError(e instanceof Error ? e.message : 'Errore di connessione.'); }
    finally { setCategoryDeleting(false); }
  };

  const saveDepartment = async (event: React.FormEvent, isEdit = editingDepartmentId !== null) => {
    event.preventDefault(); setDepartmentSaving(true); setDepartmentError(''); setDepartmentNotice('');
    const targetId = isEdit ? editingDepartmentId : null;
    try {
      const response = await fetch(`${isEdit ? `/api/admin/departments/${targetId}` : '/api/admin/departments'}${eventQuery}`, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...departmentForm, name: departmentForm.name.trim(), printer_id: Number(departmentForm.printer_id) }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 403) onAuthExpired();
        throw new Error(data.error || 'Salvataggio reparto non riuscito.');
      }
      resetDepartment(); await load(); setDepartmentNotice(isEdit ? 'Reparto aggiornato.' : 'Reparto creato.');
    } catch (err) { setDepartmentError(err instanceof Error ? err.message : 'Errore di connessione.'); }
    finally { setDepartmentSaving(false); }
  };

  const departmentFields = () => <div className="space-y-4">
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <label className="text-sm font-semibold text-slate-700">Nome reparto
        <input required maxLength={50} value={departmentForm.name} onChange={(e) => setDepartmentForm({ ...departmentForm, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" />
      </label>
      <label className="text-sm font-semibold text-slate-700">Stampante associata
        <select required value={departmentForm.printer_id} onChange={(e) => setDepartmentForm({ ...departmentForm, printer_id: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base">
          <option value="">Seleziona stampante</option>{printers.map((printer) => <option key={printer.id} value={printer.id}>{printer.name}{printer.is_active ? '' : ' (inattiva)'}</option>)}
        </select>
      </label>
    </div>
    <label className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm font-medium text-slate-700"><input type="checkbox" checked={departmentForm.print_covers} onChange={(e) => setDepartmentForm({ ...departmentForm, print_covers: e.target.checked })} className="h-5 w-5"/> Stampa coperti</label>
  </div>;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true); setError('');
    const payload = {
      ...form, name: form.name.trim(), price: Number(form.price), category_id: Number(form.category_id),
      department_id: Number(form.department_id), stock_qty: form.track_stock ? Number(form.stock_qty) : 0,
      variation_required: form.variation_required,
      variations: form.variations.filter((variation) => variation.name.trim()).map((variation) => ({ ...variation, name: variation.name.trim() })),
    };
    try {
      const response = await fetch(`${editingId ? `/api/admin/products/${editingId}` : '/api/admin/products'}${eventQuery}`, {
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
      const response = await fetch(`/api/admin/products/${product.id}${eventQuery}`, {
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
    const rows: unknown[][] = [['codice_articolo', 'nome', 'descrizione', 'prezzo', 'categoria', 'reparto', 'attivo', 'gestisci_giacenza', 'giacenza', 'variazione_obbligatoria', 'variazioni_json']];
    products.forEach((p) => rows.push([p.code, p.name, p.description ?? '', Number(p.price).toFixed(2).replace('.', ','), categories.find((c) => c.id === p.category_id)?.name ?? '', departments.find((d) => d.id === p.department_id)?.name ?? '', p.is_active, p.track_stock, p.stock_qty, p.variation_required, JSON.stringify(p.variations.map(({ name, is_active, has_price, price_delta }) => ({ name, is_active, has_price, price_delta })))]));
    downloadCsv('listino.csv', rows);
  };

  const importPriceList = async (file?: File) => {
    if (!file) return;
    setCsvNotice(''); setError(''); setImportRows([]);
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      const separator = text.split(/\r?\n/, 1)[0].includes(';') ? ';' : ',';
      let rows = parseCsv(text, separator);
      // Alcuni programmi salvano ogni riga CSV come un'unica cella quotata.
      if (rows.length > 0 && rows.every((row) => row.length === 1) && /^codice_articolo\s*,/i.test(rows[0][0])) {
        rows = rows.flatMap((row) => parseCsv(row[0], ',', true));
      }
      if (rows.length < 2) throw new Error('Il file CSV non contiene articoli.');
      const csvHeaders = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim().toLocaleLowerCase('it'));
      const index = (name: string) => csvHeaders.indexOf(name);
      for (const key of ['codice_articolo','nome','prezzo','categoria','reparto','attivo','gestisci_giacenza','giacenza','variazione_obbligatoria','variazioni_json']) {
        if (index(key) < 0) throw new Error(`Colonna mancante: ${key}. Usa un CSV esportato dal nuovo listino e verifica il separatore.`);
        if (index(key) !== csvHeaders.lastIndexOf(key)) throw new Error(`Colonna duplicata: ${key}.`);
      }
      const seen = new Set<string>();
      setImportRows(rows.slice(1).map((cells, i) => {
        const get = (key: string) => (cells[index(key)] ?? '').trim();
        const errors: string[] = []; if (cells.length !== csvHeaders.length) errors.push('Numero colonne non valido'); const code = get('codice_articolo').toUpperCase();
        if (!/^[A-Z0-9_-]{1,64}$/.test(code)) errors.push('Codice obbligatorio o non valido');
        if (seen.has(code)) errors.push('Codice duplicato nel file'); seen.add(code);
        const name = get('nome'); if (!name || name.length > 100) errors.push('Nome non valido');
        const existing = products.find((p) => p.code.trim().toUpperCase() === code);
        const description = index('descrizione') >= 0 ? get('descrizione') : (existing?.description ?? '');
        if (description.length > 500) errors.push('Descrizione oltre 500 caratteri');
        const rawPrice = get('prezzo').replace(',', '.'); const price = Number(rawPrice);
        if (!/^\d+(?:\.\d{1,2})?$/.test(rawPrice) || !Number.isFinite(price) || price > 99999999.99) errors.push('Prezzo non valido');
        const readBool = (key: string) => { const value = get(key).toLocaleLowerCase('it'); if (!['true','false','1','0','si','sì','no'].includes(value)) errors.push(`Valore non valido: ${key}`); return ['true','1','si','sì'].includes(value); };
        const is_active = readBool('attivo'), track_stock = readBool('gestisci_giacenza'), variation_required = readBool('variazione_obbligatoria');
        const stock_qty = Number(get('giacenza')); if (!get('giacenza') || !Number.isSafeInteger(stock_qty) || stock_qty < 0 || stock_qty > 2147483647) errors.push('Giacenza non valida');
        let variations: any[] = [];
        try { const parsed = JSON.parse(get('variazioni_json')); if (!Array.isArray(parsed) || parsed.length > 30 || parsed.some((v: any) => !v || typeof v.name !== 'string' || !v.name.trim() || v.name.trim().length > 150 || typeof v.is_active !== 'boolean' || typeof v.has_price !== 'boolean' || !Number.isFinite(Number(v.price_delta)) || Number(v.price_delta) < 0 || Number(v.price_delta) > 99999999.99 || Math.abs(Number(v.price_delta) * 100 - Math.round(Number(v.price_delta) * 100)) >= 0.000001) || new Set(parsed.map((v: any) => v.name.trim().toLocaleLowerCase('it'))).size !== parsed.length || (variation_required && !parsed.some((v: any) => v.is_active))) throw new Error(); variations = parsed; } catch { errors.push('Variazioni non valide'); }
        const categoryName = get('categoria'), departmentName = get('reparto');
        const categoryMatches = categories.filter((c) => c.name.trim().toLocaleLowerCase('it') === categoryName.toLocaleLowerCase('it'));
        const departmentMatches = departments.filter((d) => d.name.trim().toLocaleLowerCase('it') === departmentName.toLocaleLowerCase('it'));
        return { row: i + 2, code, expected_version: products.find((p) => p.code.trim().toUpperCase() === code)?.import_version ?? null, name, description, price, categoryName, departmentName, category_id: categoryMatches.length === 1 ? categoryMatches[0].id : 0, department_id: departmentMatches.length === 1 ? departmentMatches[0].id : 0, is_active, track_stock, stock_qty, variation_required, variations, errors };
      }));
    } catch (err) { setError(err instanceof Error ? err.message : 'Import CSV non riuscito.'); }
  };

  const confirmImport = async () => {
    if (!importRows.length || importRows.some((row) => row.errors.length || !row.category_id || !row.department_id)) return;
    const changedRows = importRows.filter((row) => importAction(row, products) !== 'Invariato');
    if (!changedRows.length) { setImportRows([]); setCsvNotice('Il listino è già aggiornato: nessuna modifica.'); return; }
    setSaving(true); setError('');
    try {
      const response = await fetch(`/api/admin/products/import${eventQuery}`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ rows: changedRows }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Importazione non riuscita.');
      setImportRows([]); await load(); setCsvNotice(`Importazione completata: ${data.created} creati, ${data.updated} aggiornati, ${importRows.length - changedRows.length} invariati.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Importazione non riuscita.'); }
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

  const productFields = (editing: boolean) => <>
    {!editing && <h3 className="font-bold text-lg">Nuovo articolo</h3>}
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      <label className="text-sm font-semibold text-slate-700">Codice articolo<input maxLength={64} pattern="[A-Za-z0-9_-]*" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Generato se vuoto" className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <label className="text-sm font-semibold text-slate-700">Nome articolo<input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <label className="text-sm font-semibold text-slate-700">Prezzo (€)<input required type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>
      <label className="text-sm font-semibold text-slate-700">Categoria<select required value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base"><option value="">Seleziona categoria</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-700">Reparto di preparazione<select required value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base"><option value="">Seleziona reparto</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
      <label className="flex items-center gap-2 self-end rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={form.track_stock} onChange={(e) => setForm({ ...form, track_stock: e.target.checked })} className="h-5 w-5"/> Gestisci giacenza</label>
      {form.track_stock && <label className="text-sm font-semibold text-slate-700">Porzioni disponibili<input required type="number" min="0" step="1" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base" /></label>}
    </div>
    <label className="block text-sm font-semibold text-slate-700">Descrizione (facoltativa)<textarea maxLength={500} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Ingredienti o informazioni utili agli operatori" className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-base font-normal"/><span className="block text-xs font-normal text-slate-500">Visibile nel menu operatore; non viene stampata.</span></label>
    <label className={`flex items-start gap-3 rounded-lg p-3 text-sm font-semibold ${form.variations.some((variation) => variation.name.trim() && variation.is_active) ? 'bg-blue-50 text-slate-800' : 'bg-slate-100 text-slate-500'}`}><input type="checkbox" checked={form.variation_required} disabled={!form.variations.some((variation) => variation.name.trim() && variation.is_active)} onChange={(e) => setForm({ ...form, variation_required: e.target.checked })} className="mt-0.5 h-5 w-5"/><span>Variazione obbligatoria<p className="mt-1 font-normal">Quando l’articolo viene selezionato, l’operatore deve scegliere una variazione prima di aggiungerlo all’ordine. Configura prima almeno una variazione attiva.</p></span></label>
    <fieldset className="space-y-2"><legend className="text-sm font-semibold text-slate-700">Variazioni dell’articolo</legend>{form.variations.map((variation, index) => <div key={variation.id ?? `new-${index}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2"><input aria-label={`Nome variazione ${index + 1}`} maxLength={150} value={variation.name} onChange={(e) => setForm({ ...form, variations: form.variations.map((item, i) => i === index ? { ...item, name: e.target.value } : item) })} placeholder="es. Fuori frigo" className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white p-2.5 text-base"/><label className="flex items-center gap-2 px-2 text-sm font-medium"><input type="checkbox" checked={variation.is_active} onChange={(e) => setForm({ ...form, variations: form.variations.map((item, i) => i === index ? { ...item, is_active: e.target.checked } : item) })} className="h-5 w-5"/> Attiva</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={variation.has_price} onChange={(e) => setForm({ ...form, variations: form.variations.map((item, i) => i === index ? { ...item, has_price: e.target.checked, price_delta: e.target.checked ? item.price_delta : 0 } : item) })}/> Variazione con prezzo</label>{variation.has_price && <input aria-label="Supplemento variazione" type="number" min="0" step="0.01" required value={variation.price_delta} onChange={(e) => setForm({ ...form, variations: form.variations.map((item, i) => i === index ? { ...item, price_delta: e.target.value } : item) })} className="w-28 rounded-lg border p-2 text-base"/>}<button type="button" aria-label="Rimuovi variazione" onClick={() => setForm({ ...form, variations: form.variations.filter((_, i) => i !== index) })} className="rounded-lg p-2 text-red-700 hover:bg-red-50"><X size={18}/></button></div>)}<button type="button" onClick={() => setForm({ ...form, variations: [...form.variations, { name: '', is_active: true, has_price: false, price_delta: 0 }] })} className="rounded-lg border border-blue-300 px-3 py-2 font-semibold text-blue-800">+ Aggiungi variazione</button></fieldset>
    <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-5 w-5"/> Articolo visibile nel menu</label>
    {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
    {!editing && <button disabled={saving || !categories.length || !departments.length} className="flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50"><Check size={18}/>{saving ? 'Salvataggio…' : 'Crea articolo'}</button>}
  </>;

  const categoryFields = () => <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label className="text-sm font-semibold text-slate-700">Nome categoria<input required maxLength={50} value={categoryForm.name} onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/></label>
    <label className="text-sm font-semibold text-slate-700">Colore identificativo<input type="color" value={categoryForm.color_hex} onChange={(e) => setCategoryForm({ ...categoryForm, color_hex: e.target.value })} className="mt-1 h-11 w-full rounded-lg border border-slate-300 p-1"/></label>
    <label className="text-sm font-semibold text-slate-700">Ordine nel menu<input type="number" min="0" step="1" value={categoryForm.sort_order} onChange={(e) => setCategoryForm({ ...categoryForm, sort_order: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/></label>
    <label className="flex items-center gap-2 self-end rounded-lg bg-slate-50 p-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={categoryForm.is_beverage} onChange={(e) => setCategoryForm({ ...categoryForm, is_beverage: e.target.checked })} className="h-5 w-5"/> Categoria bevande</label>
  </div>;

  const shownProducts = products.filter((p) => (showHidden || p.is_active) && p.name.toLocaleLowerCase('it').includes(search.toLocaleLowerCase('it')));

  return (
    <main className="p-4 max-w-6xl mx-auto w-full space-y-5">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900">Gestione articoli · {eventName || 'nessuna sagra selezionata'}</h2>
        <p className="text-slate-500">Modifica il listino, le giacenze e le variazioni selezionabili nel carrello di questa edizione.</p>
      </div>

      <nav aria-label="Sezioni gestione articoli" className="flex gap-2 overflow-x-auto border-b border-slate-200">
        {[
          { id: 'REPARTI', label: 'Reparti' },
          { id: 'CATEGORIE', label: 'Categorie' },
          { id: 'NUOVO', label: 'Articoli' },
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
        <form onSubmit={(event) => void saveDepartment(event, false)} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 md:p-6 space-y-4">
          <h3 className="font-bold text-lg">Nuovo reparto</h3>
          {departmentFields()}
          {departmentError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{departmentError}</p>}
          {departmentNotice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{departmentNotice}</p>}
          <button disabled={departmentSaving} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{departmentSaving ? 'Salvataggio…' : 'Crea reparto'}</button>
        </form>
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold text-lg">Reparti configurati ({departments.length})</h3><button type="button" onClick={exportDepartments} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Esporta reparti CSV</button></div>
          {departments.length === 0 ? <p className="p-5 text-slate-500">Nessun reparto configurato.</p> : <div className="divide-y divide-slate-100">
            {departments.map((department) => <article key={department.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
              <div><p className="font-bold text-slate-900">{department.name}</p><p className="text-sm text-slate-500">{department.printer_name} · {department.printer_ip}:{department.printer_port} · {department.print_covers ? 'Stampa coperti' : 'Senza coperti'}</p></div>
              <button type="button" onClick={() => editDepartment(department)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold flex items-center gap-2"><Edit3 size={16}/> Modifica</button>
            </article>)}
          </div>}
        </section>
      </section>}

      {section === 'CATEGORIE' && <section className="space-y-5">
        <form onSubmit={saveCategory} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
          <div><h3 className="text-lg font-bold">Nuova categoria</h3><p className="text-sm text-slate-500">Le categorie sono specifiche di {eventName}.</p></div>
          {categoryFields()}
          {categoryError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{categoryError}</p>}
          {categoryNotice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{categoryNotice}</p>}
          <button disabled={categorySaving} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{categorySaving ? 'Salvataggio…' : 'Crea categoria'}</button>
        </form>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4"><h3 className="text-lg font-bold">Categorie ({categories.length})</h3><button type="button" onClick={exportCategories} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Esporta categorie CSV</button></div>
          {categories.length ? <div className="divide-y divide-slate-100">{categories.map((category) => <article key={category.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="flex items-center gap-3"><span className="h-5 w-5 rounded-full border border-slate-200" style={{ backgroundColor: category.color_hex }}/><div><p className="font-bold">{category.name}</p><p className="text-sm text-slate-500">Ordine {category.sort_order} · {category.is_beverage ? 'Bevande' : 'Alimenti'} · {products.filter((product) => product.category_id === category.id).length} articoli</p></div></div><div className="flex gap-2"><button type="button" onClick={() => { setEditingCategoryId(category.id); setCategoryForm({ name: category.name, color_hex: category.color_hex, sort_order: String(category.sort_order), is_beverage: category.is_beverage }); setCategoryError(''); }} className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 font-semibold"><Edit3 size={16}/> Modifica</button><button type="button" onClick={() => { setDeleteCategoryTarget(category); setCategoryError(''); }} className="flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700"><Trash2 size={16}/> Elimina</button></div></article>)}</div> : <p className="p-5 text-slate-500">Nessuna categoria. Creane una per poter inserire articoli in questo menu.</p>}
        </section>
      </section>}

      {section === 'NUOVO' && <form onSubmit={save} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">{productFields(false)}</form>}

      {section === 'LISTINO' && <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between border-b border-slate-100">
          <h3 className="font-bold text-lg">Listino ({shownProducts.length})</h3>
          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <button type="button" onClick={exportPriceList} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Esporta CSV</button>
            <label className="inline-flex min-h-[42px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg bg-blue-700 px-3 py-2 text-center text-sm font-semibold text-white">Importa CSV<input type="file" accept=".csv,text/csv" className="hidden" disabled={saving} onChange={(e) => { void importPriceList(e.target.files?.[0]); e.currentTarget.value = ''; }}/></label>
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
      <p className="text-sm text-slate-500">Codice: {product.code} · {categories.find((c) => c.id === product.category_id)?.name ?? 'Categoria'} · {departments.find((d) => d.id === product.department_id)?.name ?? 'Reparto'} · € {Number(product.price).toFixed(2)}{product.track_stock ? ` · Giacenza: ${product.stock_qty}` : ''}</p>
                  {product.variations?.length > 0 && <p className="text-xs text-slate-400 mt-1">Variazioni: {product.variations.map((variation) => `${variation.name}${variation.is_active ? '' : ' (inattiva)'}`).join(', ')}{product.variation_required ? ' · scelta obbligatoria' : ''}</p>}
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
      {importRows.length > 0 && <div role="dialog" aria-modal="true" aria-labelledby="import-preview-title" className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4"><section className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl bg-white p-5 shadow-2xl"><h2 id="import-preview-title" className="text-xl font-bold">Anteprima importazione listino</h2><p className="my-2 text-sm text-slate-600">Associa le categorie e i reparti non riconosciuti. Nessuna modifica viene salvata prima della conferma.</p><div className="min-h-0 flex-1 space-y-3 overflow-y-auto">{importRows.map((row, index) => <details key={row.row} open={importAction(row, products) !== 'Invariato' || row.errors.length > 0 || !row.category_id || !row.department_id} className="group rounded-lg border text-sm"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 font-semibold [&::-webkit-details-marker]:hidden"><span>Riga {row.row} · {row.code} · {row.name} · {importAction(row, products)}</span><span aria-hidden="true" className="transition-transform group-open:rotate-180">⌄</span></summary><div className="px-3 pb-3"><p className="mt-1 text-slate-600">Descrizione: {row.description || 'nessuna'}</p><p className="mt-1 text-slate-600">Prezzo: € {Number.isFinite(row.price) ? row.price.toFixed(2) : '—'} · {row.is_active ? 'Visibile' : 'Nascosto'} · Giacenza: {row.track_stock ? row.stock_qty : 'non gestita'} · Variazione {row.variation_required ? 'obbligatoria' : 'facoltativa'}</p><p className="text-slate-600">Variazioni: {row.variations.map((v) => `${v.name}${v.has_price ? ` (+€ ${Number(v.price_delta).toFixed(2)})` : ''}${v.is_active ? '' : ' (inattiva)'}`).join(', ') || 'nessuna'}</p>{row.errors.length > 0 && <p className="text-red-700">{row.errors.join(' · ')}</p>}<div className="mt-2 grid gap-2 md:grid-cols-2"><label>Categoria nel file: {row.categoryName}<select value={row.category_id} onChange={(e) => setImportRows((rows) => rows.map((item, i) => i === index ? { ...item, category_id: Number(e.target.value) } : item))} className="block w-full rounded border p-2"><option value={0}>Seleziona categoria</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Reparto nel file: {row.departmentName}<select value={row.department_id} onChange={(e) => setImportRows((rows) => rows.map((item, i) => i === index ? { ...item, department_id: Number(e.target.value) } : item))} className="block w-full rounded border p-2"><option value={0}>Seleziona reparto</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label></div></div></details>)}</div>{error && <p role="alert" className="mt-2 text-red-700">{error}</p>}<div className="mt-4 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setImportRows([])} className="rounded-lg border px-4 py-2">Annulla</button><button type="button" disabled={saving || importRows.some((row) => row.errors.length > 0 || !row.category_id || !row.department_id)} onClick={() => void confirmImport()} className="rounded-lg bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-50">{saving ? 'Importazione…' : 'Conferma importazione'}</button></div></section></div>}
      {editingCategoryId !== null && <AdminEditDialog title={`Modifica categoria · ${categories.find((category) => category.id === editingCategoryId)?.name ?? categoryForm.name}`} saving={categorySaving} onClose={() => { setEditingCategoryId(null); setCategoryForm(emptyCategory); }} onSubmit={saveCategory} maxWidthClass="max-w-xl">
        {categoryFields()}{categoryError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{categoryError}</p>}
      </AdminEditDialog>}
      {editingDepartmentId !== null && <AdminEditDialog title={`Modifica reparto · ${departments.find((department) => department.id === editingDepartmentId)?.name ?? departmentForm.name}`} saving={departmentSaving} onClose={resetDepartment} onSubmit={(event) => void saveDepartment(event, true)} maxWidthClass="max-w-xl">
        {departmentFields()}{departmentError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{departmentError}</p>}
      </AdminEditDialog>}
      {deleteCategoryTarget && <div role="dialog" aria-modal="true" aria-labelledby="delete-category-title" onClick={(event) => { if (event.target === event.currentTarget && !categoryDeleting) setDeleteCategoryTarget(null); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
        <section className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h3 id="delete-category-title" className="text-xl font-extrabold">Eliminare “{deleteCategoryTarget.name}”?</h3><p className="mt-3 text-sm text-slate-600">Le categorie con articoli associati non possono essere eliminate. Sposta o elimina prima gli articoli.</p>{categoryError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{categoryError}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={categoryDeleting} onClick={() => setDeleteCategoryTarget(null)} className="rounded-lg border px-4 py-2.5 font-semibold">Annulla</button><button type="button" disabled={categoryDeleting} onClick={() => void deleteCategory()} className="rounded-lg bg-red-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">{categoryDeleting ? 'Eliminazione…' : 'Elimina categoria'}</button></div></section>
      </div>}
      {editingId && <AdminEditDialog title={`Modifica articolo · ${products.find((product) => product.id === editingId)?.name ?? form.name}`} saving={saving} onClose={resetForm} onSubmit={save} maxWidthClass="max-w-4xl">{productFields(true)}</AdminEditDialog>}
      {categories.length === 0 || departments.length === 0 ? <p className="text-sm text-amber-800 bg-amber-50 p-3 rounded-lg">Per creare articoli servono almeno una categoria e un reparto attivo.</p> : null}
    </main>
  );
}
