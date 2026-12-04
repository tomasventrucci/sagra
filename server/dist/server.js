"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const path_1 = __importDefault(require("path"));
const socket_io_1 = require("socket.io");
const dotenv_1 = __importDefault(require("dotenv"));
const crypto_1 = require("crypto");
const db_1 = require("./db");
const orderService_1 = require("./services/orderService");
dotenv_1.default.config();
const sessions = new Map();
const app = (0, express_1.default)();
const server = http_1.default.createServer(app);
const io = new socket_io_1.Server(server, { cors: { origin: '*' } });
app.use(express_1.default.json());
// 0.1 Lista utenti attivi per la schermata di login (senza esporre i PIN)
app.get('/api/users', async (_req, res) => {
    try {
        const result = await db_1.pool.query('SELECT id, name, role FROM users WHERE is_active = TRUE ORDER BY id ASC');
        res.json(result.rows);
    }
    catch (err) {
        console.error('Errore GET /api/users:', err.message);
        res.status(500).json({ error: err.message });
    }
});
// 0.2 Verifica PIN e login operatore
app.post('/api/auth/login', async (req, res) => {
    try {
        const { userId, pin } = req.body;
        const result = await db_1.pool.query('SELECT id, name, role FROM users WHERE id = $1 AND pin_code = $2 AND is_active = TRUE', [userId, pin]);
        if (result.rowCount === 0) {
            res.status(401).json({ error: 'PIN errato. Riprova.' });
            return;
        }
        const token = (0, crypto_1.randomBytes)(32).toString('hex');
        sessions.set(token, { userId: result.rows[0].id, role: result.rows[0].role });
        res.json({ user: result.rows[0], token });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// Le API di configurazione richiedono una sessione admin emessa dal login PIN.
const requireAdmin = (req, res, next) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    const session = token ? sessions.get(token) : undefined;
    if (!session || session.role !== 'ADMIN') {
        res.status(403).json({ error: 'Accesso riservato all’amministratore.' });
        return;
    }
    next();
};
const revokeUserSessions = (userId) => {
    for (const [token, session] of sessions.entries()) {
        if (session.userId === userId)
            sessions.delete(token);
    }
};
const validDepartment = (body) => {
    return typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 50 &&
        Number.isInteger(Number(body.printer_id)) && Number(body.printer_id) > 0 && typeof body.print_covers === 'boolean';
};
const validPrinter = (body) => {
    const octets = typeof body.printer_ip === 'string' ? body.printer_ip.split('.') : [];
    return typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 50 &&
        octets.length === 4 && octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255) &&
        Number.isInteger(Number(body.printer_port)) && Number(body.printer_port) >= 1 && Number(body.printer_port) <= 65535 &&
        Number.isInteger(Number(body.codepage_byte ?? 19)) && Number(body.codepage_byte ?? 19) >= 0 && Number(body.codepage_byte ?? 19) <= 255 &&
        typeof body.enable_buzzer === 'boolean' && (body.is_active === undefined || typeof body.is_active === 'boolean');
};
const validUser = (body, requirePin) => typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 80 &&
    (!requirePin && (body.pinCode === undefined || body.pinCode === '') || (typeof body.pinCode === 'string' && /^\d{4}$/.test(body.pinCode))) &&
    ['ADMIN', 'OPERATOR', 'KITCHEN'].includes(body.role) &&
    (body.is_active === undefined || typeof body.is_active === 'boolean');
const validProduct = (body) => {
    const price = Number(body.price);
    const stockQty = Number(body.stock_qty ?? 0);
    const variations = body.variations;
    const validVariations = Array.isArray(variations) && variations.length <= 30 &&
        variations.every((variation) => variation && typeof variation === 'object' &&
            (variation.id === undefined || (Number.isInteger(variation.id) && variation.id > 0)) &&
            typeof variation.name === 'string' && variation.name.trim().length > 0 && variation.name.trim().length <= 150 &&
            typeof variation.is_active === 'boolean') &&
        new Set(variations.map((variation) => variation.name.trim().toLocaleLowerCase('it'))).size === variations.length &&
        new Set(variations.filter((variation) => variation.id !== undefined).map((variation) => variation.id)).size === variations.filter((variation) => variation.id !== undefined).length;
    return typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 100 &&
        Number.isInteger(Number(body.category_id)) && Number(body.category_id) > 0 &&
        Number.isInteger(Number(body.department_id)) && Number(body.department_id) > 0 &&
        Number.isFinite(price) && price >= 0 && price <= 99999999.99 &&
        Number.isInteger(stockQty) && stockQty >= 0 &&
        typeof body.track_stock === 'boolean' &&
        (body.is_active === undefined || typeof body.is_active === 'boolean') && validVariations;
};
async function saveProductVariations(client, productId, variations) {
    const existingResult = await client.query('SELECT id FROM product_variations WHERE product_id = $1 FOR UPDATE', [productId]);
    const existingIds = new Set(existingResult.rows.map((row) => Number(row.id)));
    const retainedIds = [];
    const requestedIds = new Set(variations.filter((variation) => variation.id !== undefined).map((variation) => variation.id));
    for (const row of existingResult.rows) {
        if (requestedIds.has(Number(row.id))) {
            await client.query('UPDATE product_variations SET name = $1 WHERE id = $2', [`__rename_${(0, crypto_1.randomBytes)(16).toString('hex')}`, row.id]);
        }
    }
    for (const [index, variation] of variations.entries()) {
        const name = variation.name.trim();
        if (variation.id !== undefined) {
            if (!existingIds.has(variation.id))
                throw new Error('Una variazione non appartiene a questo articolo.');
            await client.query('UPDATE product_variations SET name = $1, sort_order = $2, is_active = $3 WHERE id = $4', [name, index, variation.is_active, variation.id]);
            retainedIds.push(variation.id);
        }
        else {
            const existingName = await client.query('SELECT id FROM product_variations WHERE product_id = $1 AND lower(btrim(name)) = lower(btrim($2)) LIMIT 1', [productId, name]);
            if (existingName.rowCount) {
                const id = existingName.rows[0].id;
                await client.query('UPDATE product_variations SET name = $1, sort_order = $2, is_active = $3 WHERE id = $4', [name, index, variation.is_active, id]);
                retainedIds.push(id);
            }
            else {
                const inserted = await client.query('INSERT INTO product_variations (product_id, name, sort_order, is_active) VALUES ($1,$2,$3,$4) RETURNING id', [productId, name, index, variation.is_active]);
                retainedIds.push(inserted.rows[0].id);
            }
        }
    }
    await client.query('UPDATE product_variations SET is_active = FALSE WHERE product_id = $1 AND NOT (id = ANY($2::integer[]))', [productId, retainedIds]);
}
// Vista completa di configurazione: include anche articoli nascosti.
app.get('/api/admin/menu', requireAdmin, async (_req, res) => {
    try {
        const [categories, departments, products, printers] = await Promise.all([
            db_1.pool.query('SELECT id, name, color_hex, sort_order, is_beverage FROM categories ORDER BY sort_order, name'),
            db_1.pool.query(`SELECT d.id, d.name, d.printer_id, p.name AS printer_name, p.printer_ip, p.printer_port,
                         p.codepage_byte, p.enable_buzzer, d.print_covers, d.is_active
                  FROM departments d JOIN printers p ON p.id=d.printer_id ORDER BY d.name`),
            db_1.pool.query(`SELECT p.id, p.category_id, p.department_id, p.name, p.price, p.track_stock, p.stock_qty,
                         p.sort_order, p.is_active,
                         COALESCE(json_agg(json_build_object('id', v.id, 'name', v.name, 'is_active', v.is_active)
                           ORDER BY v.sort_order, v.id) FILTER (WHERE v.id IS NOT NULL), '[]'::json) AS variations
                  FROM products p LEFT JOIN product_variations v ON v.product_id = p.id
                  GROUP BY p.id ORDER BY p.sort_order, p.name`),
            db_1.pool.query('SELECT id, name, printer_ip, printer_port, codepage_byte, enable_buzzer, is_active FROM printers ORDER BY name'),
        ]);
        res.json({ categories: categories.rows, departments: departments.rows, products: products.rows, printers: printers.rows });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/admin/users', requireAdmin, async (_req, res) => {
    try {
        const result = await db_1.pool.query('SELECT id, name, role, is_active, created_at FROM users ORDER BY name, id');
        res.json(result.rows);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/admin/users', requireAdmin, async (req, res) => {
    if (!validUser(req.body, true)) {
        res.status(400).json({ error: 'Controlla nome, PIN, ruolo e stato utente.' });
        return;
    }
    const { name, pinCode, role, is_active } = req.body;
    try {
        const result = await db_1.pool.query('INSERT INTO users (name, pin_code, role, is_active) VALUES ($1,$2,$3,$4) RETURNING id, name, role, is_active, created_at', [name.trim(), pinCode, role, is_active !== false]);
        res.status(201).json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.put('/api/admin/users/:id', requireAdmin, async (req, res) => {
    const userId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'Identificativo utente non valido.' });
        return;
    }
    if (!validUser(req.body, false)) {
        res.status(400).json({ error: 'Controlla nome, PIN e ruolo utente.' });
        return;
    }
    const { name, pinCode, role, is_active } = req.body;
    try {
        const current = await db_1.pool.query('SELECT role, is_active FROM users WHERE id = $1', [userId]);
        if (!current.rowCount) {
            res.status(404).json({ error: 'Utente non trovato.' });
            return;
        }
        const shouldRevoke = Boolean(pinCode) || role !== current.rows[0].role || (is_active !== false) !== current.rows[0].is_active;
        const willRemoveAdmin = current.rows[0].role === 'ADMIN' && current.rows[0].is_active && (role !== 'ADMIN' || is_active === false);
        if (willRemoveAdmin) {
            const activeAdmins = await db_1.pool.query("SELECT COUNT(*)::integer AS count FROM users WHERE role = 'ADMIN' AND is_active = TRUE");
            if (activeAdmins.rows[0].count <= 1) {
                res.status(409).json({ error: 'Non puoi disattivare o declassare l’ultimo amministratore attivo.' });
                return;
            }
        }
        const result = await db_1.pool.query(`UPDATE users SET name = $1, pin_code = COALESCE($2, pin_code), role = $3, is_active = $4
       WHERE id = $5 RETURNING id, name, role, is_active, created_at`, [name.trim(), pinCode || null, role, is_active !== false, userId]);
        if (shouldRevoke)
            revokeUserSessions(userId);
        res.json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
    const userId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'Identificativo utente non valido.' });
        return;
    }
    try {
        const user = await db_1.pool.query('SELECT role, is_active FROM users WHERE id = $1', [userId]);
        if (!user.rowCount) {
            res.status(404).json({ error: 'Utente non trovato.' });
            return;
        }
        if (user.rows[0].role === 'ADMIN' && user.rows[0].is_active) {
            const activeAdmins = await db_1.pool.query("SELECT COUNT(*)::integer AS count FROM users WHERE role = 'ADMIN' AND is_active = TRUE");
            if (activeAdmins.rows[0].count <= 1) {
                res.status(409).json({ error: 'Non puoi cancellare l’ultimo amministratore attivo.' });
                return;
            }
        }
        await db_1.pool.query('DELETE FROM users WHERE id = $1', [userId]);
        revokeUserSessions(userId);
        res.status(204).send();
    }
    catch (err) {
        if (err.code === '23503') {
            res.status(409).json({ error: 'L’utente è collegato a ordini e non può essere cancellato. Puoi disattivarlo per impedirne il login.' });
            return;
        }
        res.status(400).json({ error: err.message });
    }
});
app.get('/api/admin/printers', requireAdmin, async (_req, res) => {
    try {
        const result = await db_1.pool.query('SELECT id, name, printer_ip, printer_port, codepage_byte, enable_buzzer, is_active FROM printers ORDER BY name');
        res.json(result.rows);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/admin/printers', requireAdmin, async (req, res) => {
    if (!validPrinter(req.body)) {
        res.status(400).json({ error: 'Controlla nome, IP, porta e parametri della stampante.' });
        return;
    }
    const { name, printer_ip, printer_port, codepage_byte, enable_buzzer } = req.body;
    try {
        const result = await db_1.pool.query('INSERT INTO printers (name, printer_ip, printer_port, codepage_byte, enable_buzzer) VALUES ($1,$2,$3,$4,$5) RETURNING *', [name.trim(), printer_ip, Number(printer_port), Number(codepage_byte ?? 19), enable_buzzer]);
        io.emit('menu:updated');
        res.status(201).json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una stampante con questo nome.' : err.message });
    }
});
app.put('/api/admin/printers/:id', requireAdmin, async (req, res) => {
    const printerId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(printerId) || printerId <= 0 || !validPrinter(req.body)) {
        res.status(400).json({ error: 'Controlla i dati della stampante.' });
        return;
    }
    const { name, printer_ip, printer_port, codepage_byte, enable_buzzer, is_active } = req.body;
    try {
        if (is_active === false) {
            const used = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM departments WHERE printer_id=$1 AND is_active=TRUE', [printerId]);
            if (used.rows[0].count) {
                res.status(409).json({ error: 'Riassegna prima i reparti attivi che usano questa stampante.' });
                return;
            }
        }
        const result = await db_1.pool.query('UPDATE printers SET name=$1, printer_ip=$2, printer_port=$3, codepage_byte=$4, enable_buzzer=$5, is_active=$6 WHERE id=$7 RETURNING *', [name.trim(), printer_ip, Number(printer_port), Number(codepage_byte ?? 19), enable_buzzer, is_active !== false, printerId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Stampante non trovata.' });
            return;
        }
        io.emit('menu:updated');
        res.json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una stampante con questo nome.' : err.message });
    }
});
app.post('/api/admin/departments', requireAdmin, async (req, res) => {
    if (!validDepartment(req.body)) {
        res.status(400).json({ error: 'Controlla nome, stampante e opzione coperti.' });
        return;
    }
    const { name, printer_id, print_covers } = req.body;
    try {
        const printer = await db_1.pool.query('SELECT id FROM printers WHERE id=$1 AND is_active=TRUE', [Number(printer_id)]);
        if (!printer.rowCount) {
            res.status(400).json({ error: 'Seleziona una stampante attiva.' });
            return;
        }
        const result = await db_1.pool.query(`INSERT INTO departments (name, printer_id, print_covers) VALUES ($1,$2,$3) RETURNING id, name, printer_id, print_covers, is_active`, [name.trim(), Number(printer_id), print_covers]);
        io.emit('menu:updated');
        res.status(201).json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.put('/api/admin/departments/:id', requireAdmin, async (req, res) => {
    const departmentId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(departmentId) || departmentId <= 0) {
        res.status(400).json({ error: 'Identificativo reparto non valido.' });
        return;
    }
    if (!validDepartment(req.body)) {
        res.status(400).json({ error: 'Controlla nome, stampante e opzione coperti.' });
        return;
    }
    const { name, printer_id, print_covers } = req.body;
    try {
        const printer = await db_1.pool.query('SELECT id FROM printers WHERE id=$1 AND is_active=TRUE', [Number(printer_id)]);
        if (!printer.rowCount) {
            res.status(400).json({ error: 'Seleziona una stampante attiva.' });
            return;
        }
        const result = await db_1.pool.query(`UPDATE departments SET name=$1, printer_id=$2, print_covers=$3 WHERE id=$4
       RETURNING id, name, printer_id, print_covers, is_active`, [name.trim(), Number(printer_id), print_covers, departmentId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Reparto non trovato.' });
            return;
        }
        io.emit('menu:updated');
        res.json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.post('/api/admin/products', requireAdmin, async (req, res) => {
    if (!validProduct(req.body)) {
        res.status(400).json({ error: 'Controlla i dati dell’articolo.' });
        return;
    }
    const { name, price, category_id, department_id, track_stock, stock_qty, variations, is_active } = req.body;
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const result = await client.query(`INSERT INTO products (name, price, category_id, department_id, track_stock, stock_qty, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [name.trim(), price, category_id, department_id, track_stock, track_stock ? stock_qty : 0, is_active !== false]);
        const product = result.rows[0];
        await saveProductVariations(client, product.id, variations);
        await client.query('COMMIT');
        io.emit('menu:updated');
        res.status(201).json(product);
    }
    catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.code === '23503' ? 'Categoria o reparto non valido.' : err.message });
    }
    finally {
        client.release();
    }
});
app.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
    const productId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
        res.status(400).json({ error: 'Identificativo articolo non valido.' });
        return;
    }
    if (!validProduct(req.body)) {
        res.status(400).json({ error: 'Controlla i dati dell’articolo.' });
        return;
    }
    const { name, price, category_id, department_id, track_stock, stock_qty, variations, is_active } = req.body;
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const result = await client.query(`UPDATE products SET name=$1, price=$2, category_id=$3, department_id=$4,
       track_stock=$5, stock_qty=$6, is_active=$7
       WHERE id=$8 RETURNING *`, [name.trim(), price, category_id, department_id, track_stock, track_stock ? stock_qty : 0, is_active !== false, productId]);
        if (!result.rowCount) {
            await client.query('ROLLBACK');
            res.status(404).json({ error: 'Articolo non trovato.' });
            return;
        }
        await saveProductVariations(client, productId, variations);
        await client.query('COMMIT');
        io.emit('menu:updated');
        res.json(result.rows[0]);
    }
    catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.code === '23503' ? 'Categoria o reparto non valido.' : err.message });
    }
    finally {
        client.release();
    }
});
// 1. Endpoint Menu (Categorie e Prodotti attivi)
app.get('/api/menu', async (_req, res) => {
    try {
        const catRes = await db_1.pool.query('SELECT * FROM categories ORDER BY sort_order ASC');
        const prodRes = await db_1.pool.query(`
      SELECT p.id, p.category_id, p.department_id, p.name, p.price, p.track_stock, p.stock_qty,
             p.sort_order, p.is_active, c.is_beverage,
             COALESCE(json_agg(json_build_object('id', v.id, 'name', v.name)
               ORDER BY v.sort_order, v.id) FILTER (WHERE v.id IS NOT NULL AND v.is_active), '[]'::json) AS variations
      FROM products p 
      JOIN categories c ON p.category_id = c.id 
      LEFT JOIN product_variations v ON v.product_id = p.id
      WHERE p.is_active = TRUE 
      GROUP BY p.id, c.is_beverage ORDER BY p.sort_order ASC
    `);
        res.json({ categories: catRes.rows, products: prodRes.rows });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// 2. Endpoint Storico Ordini dell'Operatore per la serata attiva
app.get('/api/orders/my', async (req, res) => {
    try {
        const userId = Number(req.query.userId);
        if (!userId) {
            res.status(400).json({ error: 'userId mancante' });
            return;
        }
        const ordRes = await db_1.pool.query(`SELECT o.* FROM orders o
       JOIN events e ON o.event_id = e.id
       WHERE e.is_active = TRUE AND o.user_id = $1
       ORDER BY o.created_at DESC`, [userId]);
        res.json(ordRes.rows);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// 3. Endpoint Creazione Ordine, Sconti, Scalo Giacenze e Stampa Custom
app.post('/api/orders', async (req, res) => {
    try {
        const result = await (0, orderService_1.createOrderTransaction)(req.body, io);
        res.status(201).json(result);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// 4. Erogazione file statici del Frontend React compilato (client/dist)
const clientDistPath = path_1.default.join(__dirname, '../../client/dist');
app.use(express_1.default.static(clientDistPath));
// Fallback SPA compatibile con Express 5
app.get('/{*splat}', (_req, res) => {
    res.sendFile(path_1.default.join(clientDistPath, 'index.html'));
});
const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Sagra attivo su http://0.0.0.0:${PORT}`);
});
