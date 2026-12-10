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
const printerService_1 = require("./services/printerService");
const printerHealthService_1 = require("./services/printerHealthService");
dotenv_1.default.config();
const sessions = new Map();
const userLocks = new Map();
async function withUserLock(userId, work) {
    const previous = userLocks.get(userId) ?? Promise.resolve();
    let release;
    const next = new Promise((resolve) => { release = resolve; });
    const tail = previous.then(() => next);
    userLocks.set(userId, tail);
    await previous;
    try {
        return await work();
    }
    finally {
        release();
        if (userLocks.get(userId) === tail)
            userLocks.delete(userId);
    }
}
const app = (0, express_1.default)();
const server = http_1.default.createServer(app);
const io = new socket_io_1.Server(server, { cors: { origin: '*' } });
const sessionSockets = io.of('/session');
const sessionSocketOwners = new Map();
sessionSockets.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !sessions.has(token)) {
        next(new Error('SESSION_INVALID'));
        return;
    }
    if (sessionSocketOwners.has(token)) {
        next(new Error('SESSION_IN_USE'));
        return;
    }
    socket.data.sessionToken = token;
    sessionSocketOwners.set(token, socket.id);
    next();
});
sessionSockets.on('connection', (socket) => {
    const token = socket.data.sessionToken;
    if (!sessions.has(token)) {
        sessionSocketOwners.delete(token);
        socket.disconnect();
        return;
    }
    void socket.join(token);
    socket.on('disconnect', () => { if (sessionSocketOwners.get(token) === socket.id)
        sessionSocketOwners.delete(token); });
});
const printerHealthMonitor = new printerHealthService_1.PrinterHealthMonitor(db_1.pool, (snapshot) => io.emit('printer:status', snapshot));
app.use(express_1.default.json({ limit: '2mb' }));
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
        const { userId, pin, replaceSession } = req.body;
        if (replaceSession !== undefined && typeof replaceSession !== 'boolean') {
            res.status(400).json({ error: 'Richiesta non valida.' });
            return;
        }
        const result = await db_1.pool.query('SELECT id, name, role, cash_change_enabled, font_scale FROM users WHERE id = $1 AND pin_code = $2 AND is_active = TRUE', [userId, pin]);
        if (result.rowCount === 0) {
            res.status(401).json({ error: 'PIN errato. Riprova.' });
            return;
        }
        const user = result.rows[0];
        const prior = [...sessions.entries()].filter(([, session]) => session.userId === user.id);
        let draftSyncWarning = false;
        if (replaceSession === true && user.role === 'OPERATOR' && prior.length) {
            try {
                const replies = await sessionSockets.to(prior[0][0]).timeout(2500).emitWithAck('draft:flush');
                draftSyncWarning = replies.length !== 1 || replies[0]?.synced !== true;
            }
            catch {
                draftSyncWarning = true;
            }
        }
        await withUserLock(user.id, async () => {
            const previous = [...sessions.entries()].filter(([, session]) => session.userId === user.id);
            if (previous.length && replaceSession !== true) {
                res.status(409).json({ code: 'SESSION_ACTIVE', error: 'Questo utente è già connesso.' });
                return;
            }
            if (replaceSession === true && previous.some(([oldToken]) => !prior.some(([originalToken]) => originalToken === oldToken))) {
                res.status(409).json({ code: 'SESSION_ACTIVE', error: 'La sessione attiva è cambiata. Conferma nuovamente per accedere.' });
                return;
            }
            for (const [oldToken] of previous) {
                sessions.delete(oldToken);
                sessionSockets.to(oldToken).emit('session:replaced');
                sessionSockets.in(oldToken).disconnectSockets();
            }
            const token = (0, crypto_1.randomBytes)(32).toString('hex');
            sessions.set(token, { userId: user.id, role: user.role });
            res.json({ user, token, draftSyncWarning });
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// Le API di configurazione richiedono una sessione admin emessa dal login PIN.
const requireAdmin = (req, res, next) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    const session = token ? sessions.get(token) : undefined;
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    if (session.role !== 'ADMIN') {
        res.status(403).json({ error: 'Accesso riservato all’amministratore.' });
        return;
    }
    next();
};
const revokeUserSessions = (userId) => {
    for (const [token, session] of sessions.entries()) {
        if (session.userId === userId) {
            sessions.delete(token);
            sessionSockets.to(token).emit('session:revoked');
            sessionSockets.in(token).disconnectSockets();
        }
    }
};
const requestSession = (req) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    return token ? sessions.get(token) : undefined;
};
app.get('/api/auth/session', (req, res) => {
    if (!requestSession(req)) {
        res.status(401).json({ error: 'Sessione non più valida.' });
        return;
    }
    res.json({ active: true });
});
app.post('/api/auth/logout', (req, res) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    if (token) {
        sessions.delete(token);
        sessionSockets.in(token).disconnectSockets();
    }
    res.status(204).end();
});
app.get('/api/me/order-draft', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    if (session.role !== 'OPERATOR') {
        res.status(403).json({ error: 'Accesso riservato agli operatori.' });
        return;
    }
    try {
        const localDraftId = typeof req.query.localDraftId === 'string' && /^[a-f0-9]{32}$/.test(req.query.localDraftId) ? req.query.localDraftId : null;
        const [result, active, completed] = await Promise.all([db_1.pool.query(`SELECT d.event_id,d.draft_id,d.data,d.updated_at FROM order_drafts d
      JOIN events e ON e.id=d.event_id AND e.is_active=TRUE WHERE d.user_id=$1`, [session.userId]),
            db_1.pool.query('SELECT id FROM events WHERE is_active=TRUE LIMIT 1'),
            localDraftId ? db_1.pool.query('SELECT daily_number FROM orders WHERE client_draft_id=$1 AND user_id=$2', [localDraftId, session.userId]) : Promise.resolve({ rows: [] }),
        ]);
        if (!requestSession(req)) {
            res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
            return;
        }
        res.json({ draft: result.rows[0] ?? null, activeEventId: active.rows[0]?.id ?? null, localConfirmedOrder: completed.rows[0]?.daily_number ?? null });
    }
    catch {
        res.status(500).json({ error: 'Impossibile caricare la bozza ordine.' });
    }
});
app.put('/api/me/order-draft', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    if (session.role !== 'OPERATOR') {
        res.status(403).json({ error: 'Accesso riservato agli operatori.' });
        return;
    }
    const { eventId, draftId, data } = req.body;
    if (!Number.isInteger(eventId) || eventId <= 0 || typeof draftId !== 'string' || !/^[a-f0-9]{32}$/.test(draftId) || !data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.items) || data.items.length > 500) {
        res.status(400).json({ error: 'Bozza ordine non valida.' });
        return;
    }
    try {
        await withUserLock(session.userId, async () => {
            if (!requestSession(req)) {
                res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
                return;
            }
            const active = await db_1.pool.query('SELECT id FROM events WHERE id=$1 AND is_active=TRUE', [eventId]);
            if (!active.rowCount) {
                res.status(409).json({ error: 'La sagra della bozza non è più attiva.' });
                return;
            }
            const completed = await db_1.pool.query('SELECT 1 FROM orders WHERE client_draft_id=$1', [draftId]);
            if (completed.rowCount) {
                res.status(409).json({ code: 'DRAFT_COMPLETED', error: 'Questa bozza è già stata confermata.' });
                return;
            }
            await db_1.pool.query(`INSERT INTO order_drafts(user_id,event_id,draft_id,data) VALUES ($1,$2,$3,$4)
        ON CONFLICT (user_id) DO UPDATE SET event_id=EXCLUDED.event_id,draft_id=EXCLUDED.draft_id,data=EXCLUDED.data,updated_at=NOW()`, [session.userId, eventId, draftId, JSON.stringify(data)]);
            res.json({ saved: true });
        });
    }
    catch {
        res.status(500).json({ error: 'Impossibile sincronizzare la bozza ordine.' });
    }
});
app.get('/api/me/font-scale', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    try {
        const result = await db_1.pool.query('SELECT font_scale FROM users WHERE id=$1 AND is_active=TRUE', [session.userId]);
        if (!result.rowCount) {
            res.status(401).json({ error: 'Utente non disponibile. Accedi di nuovo.' });
            return;
        }
        res.json({ fontScale: result.rows[0].font_scale });
    }
    catch {
        res.status(500).json({ error: 'Impossibile caricare la dimensione del testo.' });
    }
});
app.put('/api/me/font-scale', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    const { fontScale } = req.body;
    if (!Number.isInteger(fontScale) || ![90, 100, 110, 120, 130].includes(fontScale)) {
        res.status(400).json({ error: 'Dimensione del testo non valida.' });
        return;
    }
    try {
        const result = await db_1.pool.query('UPDATE users SET font_scale=$1 WHERE id=$2 AND is_active=TRUE RETURNING font_scale', [fontScale, session.userId]);
        if (!result.rowCount) {
            res.status(401).json({ error: 'Utente non disponibile. Accedi di nuovo.' });
            return;
        }
        res.json({ fontScale: result.rows[0].font_scale });
    }
    catch {
        res.status(500).json({ error: 'Impossibile salvare la dimensione del testo.' });
    }
});
const validDepartment = (body) => {
    return typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 50 &&
        Number.isInteger(Number(body.printer_id)) && Number(body.printer_id) > 0 && typeof body.print_covers === 'boolean';
};
const validPrinter = (body) => {
    const octets = typeof body.printer_ip === 'string' ? body.printer_ip.split('.') : [];
    return typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 50 &&
        [['GENERIC', 'ESC_POS'], ['SEWOO', 'SLK-TS100'], ['SEWOO', 'LK-T32EB']].some(([manufacturer, model]) => body.manufacturer === manufacturer && body.model === model) &&
        octets.length === 4 && octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255) &&
        Number.isInteger(Number(body.printer_port)) && Number(body.printer_port) >= 1 && Number(body.printer_port) <= 65535 &&
        Number.isInteger(Number(body.codepage_byte ?? 19)) && Number(body.codepage_byte ?? 19) >= 0 && Number(body.codepage_byte ?? 19) <= 255 &&
        Number.isInteger(Number(body.profile_id)) && Number(body.profile_id) > 0 &&
        typeof body.enable_buzzer === 'boolean' && (body.is_active === undefined || typeof body.is_active === 'boolean');
};
const toPrinterConfig = (row) => ({
    name: row.printer_name ?? row.name,
    manufacturer: row.manufacturer,
    model: row.model,
    printer_ip: row.printer_ip,
    printer_port: row.printer_port,
    codepage_byte: row.codepage_byte,
    enable_buzzer: row.enable_buzzer,
    profile: {
        fonts: row.profile_fonts ?? row.fonts,
        uppercase_sections: row.profile_uppercase_sections ?? row.uppercase_sections,
        header_text: row.profile_header_text ?? row.header_text ?? '',
        footer_text: row.profile_footer_text ?? row.footer_text ?? '',
        header_size: row.profile_header_size ?? row.header_size ?? 'normal',
        order_info_size: row.profile_order_info_size ?? row.order_info_size ?? 'double',
        items_size: row.profile_items_size ?? row.items_size ?? 'doubleHeight',
        footer_size: row.profile_footer_size ?? row.footer_size ?? 'normal',
        receipt_header_text: row.profile_receipt_header_text ?? row.receipt_header_text ?? '',
        receipt_footer_text: row.profile_receipt_footer_text ?? row.receipt_footer_text ?? '',
        receipt_header_size: row.profile_receipt_header_size ?? row.receipt_header_size ?? 'normal',
        receipt_order_info_size: row.profile_receipt_order_info_size ?? row.receipt_order_info_size ?? 'double',
        receipt_items_size: row.profile_receipt_items_size ?? row.receipt_items_size ?? 'normal',
        receipt_footer_size: row.profile_receipt_footer_size ?? row.receipt_footer_size ?? 'normal',
    },
});
const validPrintProfile = (body) => typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 50 &&
    typeof body.header_text === 'string' && body.header_text.length <= 1000 &&
    typeof body.footer_text === 'string' && body.footer_text.length <= 1000 &&
    typeof body.receipt_header_text === 'string' && body.receipt_header_text.length <= 1000 &&
    typeof body.receipt_footer_text === 'string' && body.receipt_footer_text.length <= 1000 &&
    ['internal', 'receipt'].every((layout) => ['header', 'orderInfo', 'items', 'footer'].every((section) => typeof body.uppercase_sections?.[layout]?.[section] === 'boolean')) &&
    ['internal', 'receipt'].every((layout) => ['service', 'table', 'customer', 'covers', 'pager', 'operator', 'orderNumber', 'time'].every((field) => typeof body.visible_fields?.[layout]?.[field] === 'boolean')) &&
    ['internal', 'receipt'].every((layout) => ['header', 'orderInfo', 'items', 'footer'].every((section) => ['A', 'B'].includes(body.fonts?.[layout]?.[section]))) &&
    ['left', 'right'].includes(body.receipt_price_alignment) &&
    ['header_size', 'order_info_size', 'items_size', 'footer_size', 'receipt_header_size', 'receipt_order_info_size', 'receipt_items_size', 'receipt_footer_size'].every((field) => ['normal', 'doubleHeight', 'double'].includes(body[field]));
const validCategory = (body) => typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 50 &&
    typeof body.color_hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color_hex) &&
    Number.isInteger(Number(body.sort_order)) && Number(body.sort_order) >= 0 && typeof body.is_beverage === 'boolean';
const validOrderMode = (body) => typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 50 &&
    ['requires_table', 'requires_customer', 'requires_covers', 'requires_pager'].every((field) => typeof body[field] === 'boolean') &&
    Number.isInteger(Number(body.sort_order)) && Number(body.sort_order) >= 0 &&
    [body.receipt_printer_id, body.receipt_replaces_department_id].every((value) => value === undefined || value === null || (Number.isInteger(Number(value)) && Number(value) > 0)) &&
    (body.receipt_printer_id !== undefined || body.receipt_replaces_department_id == null) &&
    (body.is_active === undefined || typeof body.is_active === 'boolean');
const requestEventId = (req) => {
    const eventId = Number(req.query.eventId);
    return Number.isInteger(eventId) && eventId > 0 ? eventId : null;
};
const validateModePrintRouting = async (eventId, body) => {
    const printerId = body.receipt_printer_id == null ? null : Number(body.receipt_printer_id);
    const departmentId = body.receipt_replaces_department_id == null ? null : Number(body.receipt_replaces_department_id);
    if (!printerId && departmentId)
        return 'Seleziona prima la stampante del riepilogo.';
    if (!printerId)
        return null;
    const printer = await db_1.pool.query('SELECT id FROM printers WHERE id=$1 AND event_id=$2 AND is_active=TRUE', [printerId, eventId]);
    if (!printer.rowCount)
        return 'La stampante del riepilogo deve essere attiva e appartenere alla sagra selezionata.';
    if (departmentId) {
        const department = await db_1.pool.query('SELECT id FROM departments WHERE id=$1 AND event_id=$2 AND printer_id=$3 AND is_active=TRUE', [departmentId, eventId, printerId]);
        if (!department.rowCount)
            return 'Il reparto da sostituire deve essere attivo e usare la stampante selezionata per il riepilogo.';
    }
    return null;
};
const validUser = (body, requirePin) => typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 80 &&
    (!requirePin && (body.pinCode === undefined || body.pinCode === '') || (typeof body.pinCode === 'string' && /^\d{4}$/.test(body.pinCode))) &&
    ['ADMIN', 'OPERATOR', 'KITCHEN'].includes(body.role) &&
    (body.is_active === undefined || typeof body.is_active === 'boolean');
const validProduct = (body) => {
    const price = Number(body.price);
    const stockQty = Number(body.stock_qty ?? 0);
    const variations = body.variations;
    const variationRequired = body.variation_required === true;
    const validVariations = Array.isArray(variations) && variations.length <= 30 &&
        variations.every((variation) => variation && typeof variation === 'object' &&
            (variation.id === undefined || (Number.isInteger(variation.id) && variation.id > 0)) &&
            typeof variation.name === 'string' && variation.name.trim().length > 0 && variation.name.trim().length <= 150 &&
            typeof variation.is_active === 'boolean' && (variation.has_price === undefined || typeof variation.has_price === 'boolean') && Number.isFinite(Number(variation.price_delta ?? 0)) && Number(variation.price_delta ?? 0) >= 0 && Number(variation.price_delta ?? 0) <= 99999999.99 && Math.abs(Number(variation.price_delta ?? 0) * 100 - Math.round(Number(variation.price_delta ?? 0) * 100)) < 0.000001) &&
        new Set(variations.map((variation) => variation.name.trim().toLocaleLowerCase('it'))).size === variations.length &&
        new Set(variations.filter((variation) => variation.id !== undefined).map((variation) => variation.id)).size === variations.filter((variation) => variation.id !== undefined).length;
    return typeof body.name === 'string' && body.name.trim().length > 0 && body.name.trim().length <= 100 &&
        (body.description === undefined || (typeof body.description === 'string' && body.description.length <= 500)) &&
        (body.code === undefined || (typeof body.code === 'string' && body.code.trim().length <= 64 && (body.code.trim() === '' || /^[A-Za-z0-9_-]+$/.test(body.code.trim())))) &&
        Number.isInteger(Number(body.category_id)) && Number(body.category_id) > 0 &&
        Number.isInteger(Number(body.department_id)) && Number(body.department_id) > 0 &&
        Number.isFinite(price) && price >= 0 && price <= 99999999.99 && Math.abs(price * 100 - Math.round(price * 100)) < 0.000001 &&
        Number.isInteger(stockQty) && stockQty >= 0 && stockQty <= 2147483647 &&
        typeof body.track_stock === 'boolean' && typeof body.variation_required === 'boolean' &&
        (!variationRequired || (Array.isArray(variations) && variations.some((variation) => variation.is_active))) &&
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
            await client.query('UPDATE product_variations SET name = $1, sort_order = $2, is_active = $3, has_price=$5, price_delta=$6 WHERE id = $4', [name, index, variation.is_active, variation.id, variation.has_price === true, variation.has_price ? Number(variation.price_delta) : 0]);
            retainedIds.push(variation.id);
        }
        else {
            const existingName = await client.query('SELECT id FROM product_variations WHERE product_id = $1 AND lower(btrim(name)) = lower(btrim($2)) LIMIT 1', [productId, name]);
            if (existingName.rowCount) {
                const id = existingName.rows[0].id;
                await client.query('UPDATE product_variations SET name = $1, sort_order = $2, is_active = $3, has_price=$5, price_delta=$6 WHERE id = $4', [name, index, variation.is_active, id, variation.has_price === true, variation.has_price ? Number(variation.price_delta) : 0]);
                retainedIds.push(id);
            }
            else {
                const inserted = await client.query('INSERT INTO product_variations (product_id, name, sort_order, is_active,has_price,price_delta) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [productId, name, index, variation.is_active, variation.has_price === true, variation.has_price ? Number(variation.price_delta) : 0]);
                retainedIds.push(inserted.rows[0].id);
            }
        }
    }
    await client.query('UPDATE product_variations SET is_active = FALSE WHERE product_id = $1 AND NOT (id = ANY($2::integer[]))', [productId, retainedIds]);
}
// Vista completa di configurazione: include anche articoli nascosti.
app.get('/api/admin/menu', requireAdmin, async (req, res) => {
    const eventId = Number(req.query.eventId);
    if (!Number.isInteger(eventId) || eventId <= 0) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    try {
        const [categories, departments, products, printers] = await Promise.all([
            db_1.pool.query('SELECT id, name, color_hex, sort_order, is_beverage FROM categories WHERE event_id=$1 ORDER BY sort_order, name', [eventId]),
            db_1.pool.query(`SELECT d.id, d.name, d.printer_id, p.name AS printer_name, p.manufacturer, p.model, p.printer_ip, p.printer_port,
                         p.codepage_byte, p.enable_buzzer, d.print_covers, d.is_active
                  FROM departments d JOIN printers p ON p.id=d.printer_id WHERE d.event_id=$1 ORDER BY d.name`, [eventId]),
            db_1.pool.query(`SELECT p.id, p.code, p.category_id, p.department_id, p.name, p.description, p.price, p.track_stock, p.stock_qty, p.variation_required,
                         p.sort_order, p.is_active, md5(to_jsonb(p)::text || COALESCE((SELECT jsonb_agg(to_jsonb(pv) ORDER BY pv.id)::text FROM product_variations pv WHERE pv.product_id=p.id), '[]')) AS import_version,
                         COALESCE(json_agg(json_build_object('id', v.id, 'name', v.name, 'is_active', v.is_active, 'has_price', v.has_price, 'price_delta', v.price_delta)
                           ORDER BY v.sort_order, v.id) FILTER (WHERE v.id IS NOT NULL), '[]'::json) AS variations
                  FROM products p LEFT JOIN product_variations v ON v.product_id = p.id
                  WHERE p.event_id=$1 GROUP BY p.id ORDER BY p.sort_order, p.name`, [eventId]),
            db_1.pool.query('SELECT id,name,manufacturer,model,printer_ip,printer_port,codepage_byte,enable_buzzer,is_active FROM printers WHERE event_id=$1 ORDER BY name', [eventId]),
        ]);
        res.json({ categories: categories.rows, departments: departments.rows, products: products.rows, printers: printers.rows });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/admin/events', requireAdmin, async (_req, res) => {
    try {
        const result = await db_1.pool.query(`SELECT e.id, e.name, e.is_active, e.opened_at, e.closed_at,
      (SELECT COUNT(*)::integer FROM products p WHERE p.event_id=e.id) AS product_count
      FROM events e ORDER BY e.opened_at DESC, e.id DESC`);
        res.json(result.rows);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/admin/satispay', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra.' });
        return;
    }
    try {
        const result = await db_1.pool.query('SELECT satispay_enabled,satispay_qr,satispay_qr_mime FROM events WHERE id=$1', [eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Sagra non trovata.' });
            return;
        }
        const row = result.rows[0];
        res.json({ enabled: row.satispay_enabled, image: row.satispay_qr ? `data:${row.satispay_qr_mime};base64,${row.satispay_qr.toString('base64')}` : null });
    }
    catch {
        res.status(500).json({ error: 'Impossibile caricare la configurazione Satispay.' });
    }
});
app.put('/api/admin/satispay', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const { enabled, image } = req.body;
    if (!eventId || typeof enabled !== 'boolean' || (image !== null && typeof image !== 'string')) {
        res.status(400).json({ error: 'Configurazione Satispay non valida.' });
        return;
    }
    let bytes = null;
    let mime = null;
    if (image) {
        const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
        if (!match || match[2].length > 1398104) {
            res.status(400).json({ error: 'Usa un’immagine PNG o JPEG di massimo 1 MB.' });
            return;
        }
        mime = match[1];
        bytes = Buffer.from(match[2], 'base64');
        const png = bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        const jpeg = bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217;
        if (bytes.length > 1048576 || (mime === 'image/png' ? !png : !jpeg)) {
            res.status(400).json({ error: 'Il file non è un’immagine PNG o JPEG valida.' });
            return;
        }
    }
    if (enabled && !bytes) {
        res.status(400).json({ error: 'Carica un QR code prima di abilitare Satispay.' });
        return;
    }
    try {
        const result = await db_1.pool.query('UPDATE events SET satispay_enabled=$1,satispay_qr=$2,satispay_qr_mime=$3 WHERE id=$4 RETURNING id', [enabled, bytes, mime, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Sagra non trovata.' });
            return;
        }
        io.emit('payment:updated', { eventId });
        res.json({ saved: true });
    }
    catch {
        res.status(500).json({ error: 'Impossibile salvare la configurazione Satispay.' });
    }
});
app.get('/api/payment/satispay', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    if (session.role !== 'OPERATOR') {
        res.status(403).json({ error: 'Accesso riservato agli operatori.' });
        return;
    }
    try {
        const result = await db_1.pool.query('SELECT id,satispay_enabled,satispay_qr,satispay_qr_mime FROM events WHERE is_active=TRUE');
        const row = result.rows[0];
        if (!row?.satispay_enabled || !row.satispay_qr) {
            res.json({ enabled: false });
            return;
        }
        res.set('Cache-Control', 'no-store').json({ enabled: true, eventId: row.id, hash: (0, crypto_1.createHash)('sha256').update(row.satispay_qr).digest('hex'), image: `data:${row.satispay_qr_mime};base64,${row.satispay_qr.toString('base64')}` });
    }
    catch {
        res.status(500).json({ error: 'Impossibile caricare il QR Satispay.' });
    }
});
app.post('/api/admin/categories', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId || !validCategory(req.body)) {
        res.status(400).json({ error: 'Controlla sagra, nome, colore, ordinamento e tipo categoria.' });
        return;
    }
    const { name, color_hex, sort_order, is_beverage } = req.body;
    try {
        const result = await db_1.pool.query('INSERT INTO categories (event_id,name,color_hex,sort_order,is_beverage) VALUES ($1,$2,$3,$4,$5) RETURNING id,event_id,name,color_hex,sort_order,is_beverage', [eventId, name.trim(), color_hex, Number(sort_order), is_beverage]);
        io.emit('menu:updated');
        res.status(201).json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una categoria con questo nome in questa sagra.' : err.message });
    }
});
app.put('/api/admin/categories/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const categoryId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(categoryId) || categoryId <= 0 || !validCategory(req.body)) {
        res.status(400).json({ error: 'Controlla i dati della categoria.' });
        return;
    }
    const { name, color_hex, sort_order, is_beverage } = req.body;
    try {
        const result = await db_1.pool.query(`UPDATE categories SET name=$1,color_hex=$2,sort_order=$3,is_beverage=$4 WHERE id=$5 AND event_id=$6
      RETURNING id,event_id,name,color_hex,sort_order,is_beverage`, [name.trim(), color_hex, Number(sort_order), is_beverage, categoryId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Categoria non trovata in questa sagra.' });
            return;
        }
        io.emit('menu:updated');
        res.json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una categoria con questo nome in questa sagra.' : err.message });
    }
});
app.delete('/api/admin/categories/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const categoryId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(categoryId) || categoryId <= 0) {
        res.status(400).json({ error: 'Categoria o sagra non valida.' });
        return;
    }
    try {
        const used = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM products WHERE event_id=$1 AND category_id=$2', [eventId, categoryId]);
        if (used.rows[0].count) {
            res.status(409).json({ error: 'La categoria contiene articoli. Sposta o elimina prima gli articoli associati.' });
            return;
        }
        const result = await db_1.pool.query('DELETE FROM categories WHERE id=$1 AND event_id=$2 RETURNING id', [categoryId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Categoria non trovata.' });
            return;
        }
        io.emit('menu:updated');
        res.status(204).send();
    }
    catch (err) {
        if (err.code === '23503') {
            res.status(409).json({ error: 'La categoria è ancora utilizzata e non può essere eliminata.' });
            return;
        }
        res.status(400).json({ error: err.message });
    }
});
app.post('/api/admin/events', requireAdmin, async (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const copyConfiguration = req.body.copyConfiguration === true;
    const sourceId = Number(req.body.copyFromEventId);
    if (!name || name.length > 100 || (req.body.copyConfiguration !== undefined && typeof req.body.copyConfiguration !== 'boolean') || (copyConfiguration && (!Number.isInteger(sourceId) || sourceId <= 0))) {
        res.status(400).json({ error: 'Indica un nome valido e, se scegli di copiare, una sagra sorgente.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        if (copyConfiguration) {
            const source = await client.query('SELECT id FROM events WHERE id=$1', [sourceId]);
            if (!source.rowCount)
                throw new Error('Sagra di origine non trovata.');
        }
        const created = await client.query('INSERT INTO events (name, is_active) VALUES ($1,FALSE) RETURNING id, name, is_active, opened_at, closed_at', [name]);
        const newId = Number(created.rows[0].id);
        const copied = { printers: 0, departments: 0, categories: 0, products: 0, printProfiles: 0, orderModes: 0 };
        if (copyConfiguration) {
            await client.query('UPDATE events SET satispay_enabled=source.satispay_enabled,satispay_qr=source.satispay_qr,satispay_qr_mime=source.satispay_qr_mime FROM events source WHERE events.id=$1 AND source.id=$2', [newId, sourceId]);
            const sourceProfiles = await client.query('SELECT id,name,header_text,footer_text,header_size,order_info_size,items_size,footer_size,receipt_header_text,receipt_footer_text,receipt_header_size,receipt_order_info_size,receipt_items_size,receipt_footer_size,receipt_price_alignment,fonts,visible_fields,uppercase_sections FROM print_profiles WHERE event_id=$1 ORDER BY id', [sourceId]);
            copied.printProfiles = sourceProfiles.rowCount ?? 0;
            const profileMap = new Map();
            for (const profile of sourceProfiles.rows) {
                const copy = await client.query(`INSERT INTO print_profiles (event_id,name,header_text,footer_text,header_size,order_info_size,items_size,footer_size,receipt_header_text,receipt_footer_text,receipt_header_size,receipt_order_info_size,receipt_items_size,receipt_footer_size,receipt_price_alignment,fonts,visible_fields,uppercase_sections)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`, [newId, profile.name, profile.header_text, profile.footer_text, profile.header_size, profile.order_info_size, profile.items_size, profile.footer_size, profile.receipt_header_text, profile.receipt_footer_text, profile.receipt_header_size, profile.receipt_order_info_size, profile.receipt_items_size, profile.receipt_footer_size, profile.receipt_price_alignment, JSON.stringify(profile.fonts), JSON.stringify(profile.visible_fields), JSON.stringify(profile.uppercase_sections)]);
                profileMap.set(Number(profile.id), Number(copy.rows[0].id));
            }
            const printerMap = new Map();
            const oldPrinters = await client.query('SELECT * FROM printers WHERE event_id=$1 ORDER BY id', [sourceId]);
            copied.printers = oldPrinters.rowCount ?? 0;
            for (const printer of oldPrinters.rows) {
                const copy = await client.query(`INSERT INTO printers (event_id,name,manufacturer,model,printer_ip,printer_port,codepage_byte,enable_buzzer,profile_id,is_active)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [newId, printer.name, printer.manufacturer, printer.model, printer.printer_ip, printer.printer_port, printer.codepage_byte, printer.enable_buzzer, profileMap.get(Number(printer.profile_id)), printer.is_active]);
                printerMap.set(Number(printer.id), Number(copy.rows[0].id));
            }
            const departmentMap = new Map();
            const oldDepartments = await client.query('SELECT * FROM departments WHERE event_id=$1 ORDER BY id', [sourceId]);
            copied.departments = oldDepartments.rowCount ?? 0;
            for (const department of oldDepartments.rows) {
                const copy = await client.query(`INSERT INTO departments (event_id,name,printer_id,print_covers,is_active)
        VALUES ($1,$2,$3,$4,$5) RETURNING id`, [newId, department.name, printerMap.get(Number(department.printer_id)), department.print_covers, department.is_active]);
                departmentMap.set(Number(department.id), Number(copy.rows[0].id));
            }
            const categoryMap = new Map();
            const oldCategories = await client.query('SELECT * FROM categories WHERE event_id=$1 ORDER BY sort_order,id', [sourceId]);
            copied.categories = oldCategories.rowCount ?? 0;
            for (const category of oldCategories.rows) {
                const copy = await client.query(`INSERT INTO categories (event_id,name,color_hex,sort_order,is_beverage)
        VALUES ($1,$2,$3,$4,$5) RETURNING id`, [newId, category.name, category.color_hex, category.sort_order, category.is_beverage]);
                categoryMap.set(Number(category.id), Number(copy.rows[0].id));
            }
            const oldProducts = await client.query('SELECT * FROM products WHERE event_id=$1 ORDER BY sort_order,id', [sourceId]);
            copied.products = oldProducts.rowCount ?? 0;
            for (const product of oldProducts.rows) {
                const copy = await client.query(`INSERT INTO products (event_id,category_id,department_id,name,price,track_stock,stock_qty,variation_required,sort_order,is_active,code,description)
        VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8,$9,$10,$11) RETURNING id`, [newId, categoryMap.get(Number(product.category_id)), departmentMap.get(Number(product.department_id)), product.name, product.price, product.track_stock, product.variation_required, product.sort_order, product.is_active, product.code, product.description]);
                const variations = await client.query('SELECT name,sort_order,is_active,has_price,price_delta FROM product_variations WHERE product_id=$1 ORDER BY sort_order,id', [product.id]);
                for (const variation of variations.rows)
                    await client.query('INSERT INTO product_variations (product_id,name,sort_order,is_active,has_price,price_delta) VALUES ($1,$2,$3,$4,$5,$6)', [copy.rows[0].id, variation.name, variation.sort_order, variation.is_active, variation.has_price, variation.price_delta]);
                await client.query(`INSERT INTO kitchen_user_products(event_id,user_id,product_id)
        SELECT $1,user_id,$2 FROM kitchen_user_products WHERE event_id=$3 AND product_id=$4`, [newId, copy.rows[0].id, sourceId, product.id]);
            }
            const oldModes = await client.query('SELECT * FROM order_modes WHERE event_id=$1 ORDER BY sort_order,id', [sourceId]);
            copied.orderModes = oldModes.rowCount ?? 0;
            const modeMap = new Map();
            for (const mode of oldModes.rows) {
                const copy = await client.query(`INSERT INTO order_modes (event_id,name,requires_table,requires_customer,requires_covers,requires_pager,is_active,sort_order)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [newId, mode.name, mode.requires_table, mode.requires_customer, mode.requires_covers, mode.requires_pager, mode.is_active, mode.sort_order]);
                const newModeId = Number(copy.rows[0].id);
                modeMap.set(Number(mode.id), newModeId);
                const copiedPrinterId = printerMap.get(Number(mode.receipt_printer_id)) ?? null;
                const copiedDepartmentId = departmentMap.get(Number(mode.receipt_replaces_department_id)) ?? null;
                await client.query('UPDATE order_modes SET receipt_printer_id=$1,receipt_replaces_department_id=$2 WHERE id=$3 AND event_id=$4', [copiedPrinterId, copiedDepartmentId, newModeId, newId]);
            }
            const oldUserModes = await client.query('SELECT user_id,order_mode_id,is_default FROM user_order_modes WHERE event_id=$1', [sourceId]);
            for (const assignment of oldUserModes.rows) {
                const newModeId = modeMap.get(Number(assignment.order_mode_id));
                if (newModeId)
                    await client.query('INSERT INTO user_order_modes (event_id,user_id,order_mode_id,is_default) VALUES ($1,$2,$3,$4)', [newId, assignment.user_id, newModeId, assignment.is_default]);
            }
        }
        const modeCount = await client.query('SELECT COUNT(*)::integer AS count FROM order_modes WHERE event_id=$1', [newId]);
        if (!modeCount.rows[0].count)
            await client.query(`INSERT INTO order_modes (event_id,name,requires_table,requires_customer,requires_covers,requires_pager,sort_order)
      VALUES ($1,'Tavolo',TRUE,TRUE,TRUE,FALSE,1),($1,'Banco',FALSE,FALSE,FALSE,FALSE,2),($1,'Asporto',FALSE,FALSE,FALSE,TRUE,3)`, [newId]);
        const profileCount = await client.query('SELECT COUNT(*)::integer AS count FROM print_profiles WHERE event_id=$1', [newId]);
        if (!profileCount.rows[0].count)
            await client.query(`INSERT INTO print_profiles (event_id,name) VALUES ($1,'Interno'),($1,'Esterno')`, [newId]);
        await client.query('COMMIT');
        io.emit('sagra:created', created.rows[0]);
        res.status(201).json({ ...created.rows[0], copied: copyConfiguration ? copied : null });
    }
    catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una sagra con questo nome.' : err.message });
    }
    finally {
        client.release();
    }
});
app.put('/api/admin/events/:id', requireAdmin, async (req, res) => {
    const eventId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!Number.isInteger(eventId) || eventId <= 0 || !name || name.length > 100) {
        res.status(400).json({ error: 'Inserisci un nome valido (massimo 100 caratteri).' });
        return;
    }
    try {
        const result = await db_1.pool.query('UPDATE events SET name=$1 WHERE id=$2 RETURNING id,name,is_active,opened_at,closed_at', [name, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Sagra non trovata.' });
            return;
        }
        io.emit('menu:updated');
        io.emit('sagra:renamed', result.rows[0]);
        res.json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una sagra con questo nome.' : err.message });
    }
});
app.put('/api/admin/events/:id/activate', requireAdmin, async (req, res) => {
    const eventId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) {
        res.status(400).json({ error: 'Identificativo sagra non valido.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const target = await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [eventId]);
        if (!target.rowCount) {
            await client.query('ROLLBACK');
            res.status(404).json({ error: 'Sagra non trovata.' });
            return;
        }
        await client.query('UPDATE events SET is_active=FALSE, closed_at=NOW() WHERE is_active=TRUE AND id<>$1', [eventId]);
        const result = await client.query('UPDATE events SET is_active=TRUE, opened_at=NOW(), closed_at=NULL WHERE id=$1 RETURNING id,name,is_active,opened_at,closed_at', [eventId]);
        await client.query('COMMIT');
        io.emit('sagra:activated', result.rows[0]);
        io.emit('menu:updated');
        void printerHealthMonitor.checkNow().catch((error) => console.error('Aggiornamento stato stampanti dopo cambio sagra non riuscito:', error));
        res.json(result.rows[0]);
    }
    catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.message });
    }
    finally {
        client.release();
    }
});
app.delete('/api/admin/events/:id', requireAdmin, async (req, res) => {
    const eventId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) {
        res.status(400).json({ error: 'Identificativo sagra non valido.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const target = await client.query('SELECT id,name,is_active FROM events WHERE id=$1 FOR UPDATE', [eventId]);
        if (!target.rowCount) {
            await client.query('ROLLBACK');
            res.status(404).json({ error: 'Sagra non trovata.' });
            return;
        }
        if (target.rows[0].is_active) {
            await client.query('ROLLBACK');
            res.status(409).json({ error: 'Non puoi eliminare la sagra attiva. Attiva prima un’altra edizione.' });
            return;
        }
        const remaining = await client.query('SELECT COUNT(*)::integer AS count FROM events WHERE id<>$1', [eventId]);
        if (remaining.rows[0].count < 1) {
            await client.query('ROLLBACK');
            res.status(409).json({ error: 'Non puoi eliminare l’unica sagra rimasta.' });
            return;
        }
        await client.query(`DELETE FROM print_jobs WHERE order_id IN (SELECT id FROM orders WHERE event_id=$1)
      OR department_id IN (SELECT id FROM departments WHERE event_id=$1)`, [eventId]);
        await client.query('DELETE FROM order_items WHERE event_id=$1', [eventId]);
        await client.query('DELETE FROM orders WHERE event_id=$1', [eventId]);
        await client.query('DELETE FROM order_modes WHERE event_id=$1', [eventId]);
        await client.query('DELETE FROM product_variations WHERE product_id IN (SELECT id FROM products WHERE event_id=$1)', [eventId]);
        await client.query('DELETE FROM products WHERE event_id=$1', [eventId]);
        await client.query('DELETE FROM departments WHERE event_id=$1', [eventId]);
        await client.query('DELETE FROM printers WHERE event_id=$1', [eventId]);
        await client.query('DELETE FROM categories WHERE event_id=$1', [eventId]);
        await client.query('DELETE FROM events WHERE id=$1', [eventId]);
        await client.query('COMMIT');
        io.emit('menu:updated');
        io.emit('sagra:deleted', { id: eventId });
        res.json({ deletedId: eventId });
    }
    catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.message });
    }
    finally {
        client.release();
    }
});
app.get('/api/admin/users', requireAdmin, async (_req, res) => {
    try {
        const result = await db_1.pool.query('SELECT id, name, role, is_active, cash_change_enabled, created_at FROM users ORDER BY name, id');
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
    const { name, pinCode, role, is_active, cash_change_enabled } = req.body;
    try {
        const result = await db_1.pool.query('INSERT INTO users (name, pin_code, role, is_active, cash_change_enabled) VALUES ($1,$2,$3,$4,$5) RETURNING id, name, role, is_active, cash_change_enabled, created_at', [name.trim(), pinCode, role, is_active !== false, role === 'OPERATOR' && cash_change_enabled === true]);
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
    const { name, pinCode, role, is_active, cash_change_enabled } = req.body;
    try {
        const current = await db_1.pool.query('SELECT role, is_active, cash_change_enabled FROM users WHERE id = $1', [userId]);
        if (!current.rowCount) {
            res.status(404).json({ error: 'Utente non trovato.' });
            return;
        }
        const cashChangeEnabled = role !== 'OPERATOR' ? false : typeof cash_change_enabled === 'boolean' ? cash_change_enabled : current.rows[0].cash_change_enabled;
        const shouldRevoke = Boolean(pinCode) || role !== current.rows[0].role || (is_active !== false) !== current.rows[0].is_active || cashChangeEnabled !== current.rows[0].cash_change_enabled;
        const willRemoveAdmin = current.rows[0].role === 'ADMIN' && current.rows[0].is_active && (role !== 'ADMIN' || is_active === false);
        if (willRemoveAdmin) {
            const activeAdmins = await db_1.pool.query("SELECT COUNT(*)::integer AS count FROM users WHERE role = 'ADMIN' AND is_active = TRUE");
            if (activeAdmins.rows[0].count <= 1) {
                res.status(409).json({ error: 'Non puoi disattivare o declassare l’ultimo amministratore attivo.' });
                return;
            }
        }
        const result = await db_1.pool.query(`UPDATE users SET name = $1, pin_code = COALESCE($2, pin_code), role = $3, is_active = $4, cash_change_enabled = $5
       WHERE id = $6 RETURNING id, name, role, is_active, cash_change_enabled, created_at`, [name.trim(), pinCode || null, role, is_active !== false, cashChangeEnabled, userId]);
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
app.get('/api/admin/users/:id/categories', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const userId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'Utente o sagra non valido.' });
        return;
    }
    try {
        const user = await db_1.pool.query('SELECT id,role FROM users WHERE id=$1', [userId]);
        if (!user.rowCount) {
            res.status(404).json({ error: 'Utente non trovato.' });
            return;
        }
        const settings = await db_1.pool.query('SELECT restrict_to_assigned FROM user_category_settings WHERE event_id=$1 AND user_id=$2', [eventId, userId]);
        const restricted = user.rows[0].role !== 'ADMIN' && Boolean(settings.rows[0]?.restrict_to_assigned);
        const result = await db_1.pool.query(`SELECT c.id,c.name,
      ($3::boolean = FALSE OR EXISTS (SELECT 1 FROM user_category_permissions p WHERE p.event_id=$1 AND p.user_id=$2 AND p.category_id=c.id)) AS is_enabled
      FROM categories c WHERE c.event_id=$1 ORDER BY c.sort_order,c.name`, [eventId, userId, restricted]);
        res.json({ restricted, categories: result.rows });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.put('/api/admin/users/:id/categories', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const userId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    const { restricted, enabledCategoryIds } = req.body;
    if (!eventId || !Number.isInteger(userId) || userId <= 0 || typeof restricted !== 'boolean' || !Array.isArray(enabledCategoryIds) || enabledCategoryIds.some((id) => !Number.isInteger(id) || Number(id) <= 0) || new Set(enabledCategoryIds).size !== enabledCategoryIds.length) {
        res.status(400).json({ error: 'Controlla le categorie abilitate per l’utente.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const user = await client.query('SELECT role FROM users WHERE id=$1 FOR UPDATE', [userId]);
        if (!user.rowCount) {
            await client.query('ROLLBACK');
            res.status(404).json({ error: 'Utente non trovato.' });
            return;
        }
        if (user.rows[0].role === 'ADMIN') {
            await client.query('ROLLBACK');
            res.status(400).json({ error: 'Gli amministratori non hanno restrizioni sulle categorie.' });
            return;
        }
        const categories = await client.query('SELECT id FROM categories WHERE event_id=$1 AND id=ANY($2::integer[])', [eventId, enabledCategoryIds]);
        if ((categories.rowCount ?? 0) !== enabledCategoryIds.length) {
            await client.query('ROLLBACK');
            res.status(400).json({ error: 'Una o più categorie non appartengono alla sagra selezionata.' });
            return;
        }
        if (!restricted) {
            await client.query('DELETE FROM user_category_settings WHERE event_id=$1 AND user_id=$2', [eventId, userId]);
        }
        else {
            await client.query(`INSERT INTO user_category_settings (event_id,user_id,restrict_to_assigned) VALUES ($1,$2,TRUE)
        ON CONFLICT (event_id,user_id) DO UPDATE SET restrict_to_assigned=TRUE`, [eventId, userId]);
            await client.query('DELETE FROM user_category_permissions WHERE event_id=$1 AND user_id=$2', [eventId, userId]);
            for (const categoryId of enabledCategoryIds)
                await client.query('INSERT INTO user_category_permissions (event_id,user_id,category_id) VALUES ($1,$2,$3)', [eventId, userId, categoryId]);
        }
        await client.query('COMMIT');
        io.emit('menu:updated');
        res.json({ ok: true });
    }
    catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.message });
    }
    finally {
        client.release();
    }
});
app.get('/api/admin/users/:id/order-modes', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const userId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'Utente o sagra non valido.' });
        return;
    }
    try {
        const user = await db_1.pool.query('SELECT id,role FROM users WHERE id=$1', [userId]);
        if (!user.rowCount) {
            res.status(404).json({ error: 'Utente non trovato.' });
            return;
        }
        if (user.rows[0].role === 'ADMIN') {
            res.status(400).json({ error: 'Le modalità operative si assegnano agli operatori.' });
            return;
        }
        const result = await db_1.pool.query(`SELECT m.id,m.name,m.is_active,
        m.requires_table,m.requires_customer,m.requires_covers,m.requires_pager,m.sort_order,
        COALESCE(a.order_mode_id IS NOT NULL,FALSE) AS is_enabled,
        COALESCE(a.is_default,FALSE) AS is_default
      FROM order_modes m LEFT JOIN user_order_modes a
        ON a.event_id=m.event_id AND a.order_mode_id=m.id AND a.user_id=$2
      WHERE m.event_id=$1 ORDER BY m.sort_order,m.id`, [eventId, userId]);
        res.json({ modes: result.rows });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.put('/api/admin/users/:id/order-modes', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const userId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    const { enabledModeIds, defaultModeId } = req.body;
    if (!eventId || !Number.isInteger(userId) || userId <= 0 || !Array.isArray(enabledModeIds) || enabledModeIds.length === 0 ||
        enabledModeIds.some((id) => !Number.isInteger(id) || Number(id) <= 0) || new Set(enabledModeIds).size !== enabledModeIds.length ||
        !Number.isInteger(defaultModeId) || !enabledModeIds.includes(defaultModeId)) {
        res.status(400).json({ error: 'Assegna almeno una modalità e scegli la modalità predefinita tra quelle abilitate.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const user = await client.query('SELECT role FROM users WHERE id=$1 FOR UPDATE', [userId]);
        if (!user.rowCount) {
            await client.query('ROLLBACK');
            res.status(404).json({ error: 'Utente non trovato.' });
            return;
        }
        if (user.rows[0].role === 'ADMIN') {
            await client.query('ROLLBACK');
            res.status(400).json({ error: 'Le modalità operative si assegnano agli operatori.' });
            return;
        }
        const modes = await client.query('SELECT id FROM order_modes WHERE event_id=$1 AND is_active=TRUE AND id=ANY($2::integer[])', [eventId, enabledModeIds]);
        if ((modes.rowCount ?? 0) !== enabledModeIds.length) {
            await client.query('ROLLBACK');
            res.status(400).json({ error: 'Una modalità non esiste o è disattivata per questa sagra.' });
            return;
        }
        await client.query('DELETE FROM user_order_modes WHERE event_id=$1 AND user_id=$2', [eventId, userId]);
        for (const modeId of enabledModeIds) {
            await client.query('INSERT INTO user_order_modes (event_id,user_id,order_mode_id,is_default) VALUES ($1,$2,$3,$4)', [eventId, userId, modeId, modeId === defaultModeId]);
        }
        await client.query('COMMIT');
        io.emit('menu:updated');
        res.json({ ok: true });
    }
    catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.message });
    }
    finally {
        client.release();
    }
});
app.get('/api/admin/order-modes', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    try {
        const result = await db_1.pool.query(`SELECT m.*,(SELECT COUNT(*)::integer FROM orders o WHERE o.event_id=m.event_id AND o.order_mode_id=m.id) AS order_count
      FROM order_modes m WHERE m.event_id=$1 ORDER BY m.sort_order,m.id`, [eventId]);
        res.json(result.rows);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/admin/order-modes', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId || !validOrderMode(req.body)) {
        res.status(400).json({ error: 'Controlla nome, campi richiesti e ordinamento della modalità.' });
        return;
    }
    const { name, requires_table, requires_customer, requires_covers, requires_pager, sort_order, is_active } = req.body;
    try {
        const routingError = await validateModePrintRouting(eventId, req.body);
        if (routingError) {
            res.status(400).json({ error: routingError });
            return;
        }
        const result = await db_1.pool.query(`INSERT INTO order_modes (event_id,name,requires_table,requires_customer,requires_covers,requires_pager,sort_order,is_active,receipt_printer_id,receipt_replaces_department_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, [eventId, name.trim(), requires_table, requires_customer, requires_covers, requires_pager, Number(sort_order), is_active ?? true, req.body.receipt_printer_id ?? null, req.body.receipt_replaces_department_id ?? null]);
        io.emit('menu:updated');
        res.status(201).json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una modalità con questo nome nella sagra.' : err.message });
    }
});
app.put('/api/admin/order-modes/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const modeId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(modeId) || modeId <= 0 || !validOrderMode(req.body)) {
        res.status(400).json({ error: 'Controlla i dati della modalità.' });
        return;
    }
    const { name, requires_table, requires_customer, requires_covers, requires_pager, sort_order, is_active } = req.body;
    try {
        const routingError = await validateModePrintRouting(eventId, req.body);
        if (routingError) {
            res.status(400).json({ error: routingError });
            return;
        }
        const result = await db_1.pool.query(`UPDATE order_modes SET name=$1,requires_table=$2,requires_customer=$3,requires_covers=$4,
        requires_pager=$5,sort_order=$6,is_active=$7,receipt_printer_id=$8,receipt_replaces_department_id=$9 WHERE id=$10 AND event_id=$11 RETURNING *`, [name.trim(), requires_table, requires_customer, requires_covers, requires_pager, Number(sort_order), is_active ?? true, req.body.receipt_printer_id ?? null, req.body.receipt_replaces_department_id ?? null, modeId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Modalità non trovata.' });
            return;
        }
        if (is_active === false)
            await db_1.pool.query('DELETE FROM user_order_modes WHERE event_id=$1 AND order_mode_id=$2', [eventId, modeId]);
        io.emit('menu:updated');
        res.json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una modalità con questo nome nella sagra.' : err.message });
    }
});
app.delete('/api/admin/order-modes/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const modeId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(modeId) || modeId <= 0) {
        res.status(400).json({ error: 'Modalità o sagra non valida.' });
        return;
    }
    try {
        const used = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM orders WHERE event_id=$1 AND order_mode_id=$2', [eventId, modeId]);
        if (used.rows[0]?.count) {
            res.status(409).json({ error: 'La modalità è già presente nello storico: puoi disattivarla, ma non eliminarla.' });
            return;
        }
        const result = await db_1.pool.query('DELETE FROM order_modes WHERE id=$1 AND event_id=$2 RETURNING id', [modeId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Modalità non trovata.' });
            return;
        }
        io.emit('menu:updated');
        res.status(204).send();
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.get('/api/admin/printers', requireAdmin, async (_req, res) => {
    const eventId = requestEventId(_req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    try {
        const result = await db_1.pool.query(`SELECT p.id,p.name,p.manufacturer,p.model,p.printer_ip,p.printer_port,p.codepage_byte,p.enable_buzzer,p.is_active,p.profile_id,pr.name AS profile_name
    FROM printers p JOIN print_profiles pr ON pr.id=p.profile_id AND pr.event_id=p.event_id WHERE p.event_id=$1 ORDER BY p.name`, [eventId]);
        res.json(result.rows);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/admin/printers', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    if (!validPrinter(req.body)) {
        res.status(400).json({ error: 'Controlla nome, IP, porta e parametri della stampante.' });
        return;
    }
    const { name, manufacturer, model, printer_ip, printer_port, codepage_byte, enable_buzzer, profile_id } = req.body;
    try {
        const profile = await db_1.pool.query('SELECT id FROM print_profiles WHERE id=$1 AND event_id=$2', [Number(profile_id), eventId]);
        if (!profile.rowCount) {
            res.status(400).json({ error: 'Seleziona un profilo di stampa appartenente a questa sagra.' });
            return;
        }
        const result = await db_1.pool.query('INSERT INTO printers (event_id,name,manufacturer,model,printer_ip,printer_port,codepage_byte,enable_buzzer,profile_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *', [eventId, name.trim(), manufacturer, model, printer_ip, Number(printer_port), Number(codepage_byte ?? 19), enable_buzzer, Number(profile_id)]);
        io.emit('menu:updated');
        const health = await printerHealthMonitor.checkPrinterNow(Number(result.rows[0].id));
        res.status(201).json({ ...result.rows[0], health });
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una stampante con questo nome.' : err.message });
    }
});
app.put('/api/admin/printers/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    const printerId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(printerId) || printerId <= 0 || !validPrinter(req.body)) {
        res.status(400).json({ error: 'Controlla i dati della stampante.' });
        return;
    }
    const { name, manufacturer, model, printer_ip, printer_port, codepage_byte, enable_buzzer, is_active, profile_id } = req.body;
    try {
        const profile = await db_1.pool.query('SELECT id FROM print_profiles WHERE id=$1 AND event_id=$2', [Number(profile_id), eventId]);
        if (!profile.rowCount) {
            res.status(400).json({ error: 'Seleziona un profilo di stampa appartenente a questa sagra.' });
            return;
        }
        if (is_active === false) {
            const used = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM departments WHERE printer_id=$1 AND event_id=$2 AND is_active=TRUE', [printerId, eventId]);
            if (used.rows[0].count) {
                res.status(409).json({ error: 'Riassegna prima i reparti attivi che usano questa stampante.' });
                return;
            }
            const usedForReceipt = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM order_modes WHERE receipt_printer_id=$1 AND event_id=$2', [printerId, eventId]);
            if (usedForReceipt.rows[0].count) {
                res.status(409).json({ error: 'Modifica prima le regole di riepilogo delle modalità che usano questa stampante.' });
                return;
            }
        }
        const result = await db_1.pool.query('UPDATE printers SET name=$1,manufacturer=$2,model=$3,printer_ip=$4,printer_port=$5,codepage_byte=$6,enable_buzzer=$7,profile_id=$8,is_active=$9 WHERE id=$10 AND event_id=$11 RETURNING *', [name.trim(), manufacturer, model, printer_ip, Number(printer_port), Number(codepage_byte ?? 19), enable_buzzer, Number(profile_id), is_active !== false, printerId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Stampante non trovata.' });
            return;
        }
        io.emit('menu:updated');
        const health = await printerHealthMonitor.checkPrinterNow(printerId);
        res.json({ ...result.rows[0], health });
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già una stampante con questo nome.' : err.message });
    }
});
app.delete('/api/admin/printers/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const printerId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(printerId) || printerId <= 0) {
        res.status(400).json({ error: 'Stampante o sagra non valida.' });
        return;
    }
    try {
        const used = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM departments WHERE printer_id=$1 AND event_id=$2', [printerId, eventId]);
        if (used.rows[0].count) {
            res.status(409).json({ error: 'La stampante è assegnata a uno o più reparti. Riassegna prima i reparti.' });
            return;
        }
        const usedForReceipt = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM order_modes WHERE receipt_printer_id=$1 AND event_id=$2', [printerId, eventId]);
        if (usedForReceipt.rows[0].count) {
            res.status(409).json({ error: 'La stampante è selezionata per uno o più riepiloghi cliente. Modifica prima le regole di stampa delle modalità.' });
            return;
        }
        const result = await db_1.pool.query('DELETE FROM printers WHERE id=$1 AND event_id=$2 RETURNING id', [printerId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Stampante non trovata.' });
            return;
        }
        void printerHealthMonitor.checkNow().catch((error) => console.error('Aggiornamento stato stampanti dopo configurazione non riuscito:', error));
        res.status(204).send();
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.get('/api/admin/print-profiles', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    try {
        const result = await db_1.pool.query(`SELECT pr.id,pr.name,pr.header_text,pr.footer_text,pr.header_size,pr.order_info_size,pr.items_size,pr.footer_size,
          pr.receipt_header_text,pr.receipt_footer_text,pr.receipt_header_size,pr.receipt_order_info_size,pr.receipt_items_size,pr.receipt_footer_size,pr.receipt_price_alignment,pr.fonts,pr.visible_fields,pr.uppercase_sections,COUNT(p.id)::integer AS printer_count
      FROM print_profiles pr LEFT JOIN printers p ON p.profile_id=pr.id AND p.event_id=pr.event_id
      WHERE pr.event_id=$1 GROUP BY pr.id ORDER BY pr.name`, [eventId]);
        res.json(result.rows);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/admin/print-profiles', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId || !validPrintProfile(req.body)) {
        res.status(400).json({ error: 'Controlla nome, header e footer del profilo.' });
        return;
    }
    try {
        const result = await db_1.pool.query(`INSERT INTO print_profiles (event_id,name,header_text,footer_text,header_size,order_info_size,items_size,footer_size,receipt_header_text,receipt_footer_text,receipt_header_size,receipt_order_info_size,receipt_items_size,receipt_footer_size,receipt_price_alignment,fonts,visible_fields,uppercase_sections)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id,name,header_text,footer_text,header_size,order_info_size,items_size,footer_size,receipt_header_text,receipt_footer_text,receipt_header_size,receipt_order_info_size,receipt_items_size,receipt_footer_size,receipt_price_alignment,fonts,visible_fields,uppercase_sections`, [eventId, req.body.name.trim(), req.body.header_text, req.body.footer_text, req.body.header_size, req.body.order_info_size, req.body.items_size, req.body.footer_size, req.body.receipt_header_text, req.body.receipt_footer_text, req.body.receipt_header_size, req.body.receipt_order_info_size, req.body.receipt_items_size, req.body.receipt_footer_size, req.body.receipt_price_alignment, JSON.stringify(req.body.fonts), JSON.stringify(req.body.visible_fields), JSON.stringify(req.body.uppercase_sections)]);
        res.status(201).json({ ...result.rows[0], printer_count: 0 });
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.put('/api/admin/print-profiles/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const profileId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(profileId) || profileId <= 0 || !validPrintProfile(req.body)) {
        res.status(400).json({ error: 'Controlla nome, header e footer del profilo.' });
        return;
    }
    try {
        const result = await db_1.pool.query(`UPDATE print_profiles SET name=$1,header_text=$2,footer_text=$3,header_size=$4,order_info_size=$5,items_size=$6,footer_size=$7,
      receipt_header_text=$8,receipt_footer_text=$9,receipt_header_size=$10,receipt_order_info_size=$11,receipt_items_size=$12,receipt_footer_size=$13,receipt_price_alignment=$16,fonts=$17,visible_fields=$18,uppercase_sections=$19
      WHERE id=$14 AND event_id=$15 RETURNING id,name,header_text,footer_text,header_size,order_info_size,items_size,footer_size,receipt_header_text,receipt_footer_text,receipt_header_size,receipt_order_info_size,receipt_items_size,receipt_footer_size,receipt_price_alignment,fonts,visible_fields,uppercase_sections`, [req.body.name.trim(), req.body.header_text, req.body.footer_text, req.body.header_size, req.body.order_info_size, req.body.items_size, req.body.footer_size, req.body.receipt_header_text, req.body.receipt_footer_text, req.body.receipt_header_size, req.body.receipt_order_info_size, req.body.receipt_items_size, req.body.receipt_footer_size, profileId, eventId, req.body.receipt_price_alignment, JSON.stringify(req.body.fonts), JSON.stringify(req.body.visible_fields), JSON.stringify(req.body.uppercase_sections)]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Profilo non trovato.' });
            return;
        }
        const used = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM printers WHERE profile_id=$1 AND event_id=$2', [profileId, eventId]);
        res.json({ ...result.rows[0], printer_count: used.rows[0].count });
    }
    catch (err) {
        res.status(400).json({ error: err.code === '23505' ? 'Esiste già un profilo con questo nome.' : err.message });
    }
});
app.delete('/api/admin/print-profiles/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const profileId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(profileId) || profileId <= 0) {
        res.status(400).json({ error: 'Profilo o sagra non valido.' });
        return;
    }
    try {
        const used = await db_1.pool.query('SELECT COUNT(*)::integer AS count FROM printers WHERE profile_id=$1 AND event_id=$2', [profileId, eventId]);
        if (used.rows[0].count) {
            res.status(409).json({ error: 'Il profilo è associato a una o più stampanti e non può essere eliminato.' });
            return;
        }
        const result = await db_1.pool.query('DELETE FROM print_profiles WHERE id=$1 AND event_id=$2 RETURNING id', [profileId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Profilo non trovato.' });
            return;
        }
        res.status(204).send();
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.post('/api/admin/printers/:id/test', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const printerId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!eventId || !Number.isInteger(printerId) || printerId <= 0) {
        res.status(400).json({ error: 'Seleziona una sagra e una stampante valide.' });
        return;
    }
    try {
        const result = await db_1.pool.query(`SELECT p.name,p.manufacturer,p.model,p.printer_ip,p.printer_port,p.codepage_byte,p.enable_buzzer,
              pp.header_text AS profile_header_text,pp.footer_text AS profile_footer_text,
              pp.header_size AS profile_header_size,pp.order_info_size AS profile_order_info_size,
              pp.items_size AS profile_items_size,pp.footer_size AS profile_footer_size,
              pp.receipt_header_text AS profile_receipt_header_text,pp.receipt_footer_text AS profile_receipt_footer_text,
              pp.receipt_header_size AS profile_receipt_header_size,pp.receipt_order_info_size AS profile_receipt_order_info_size,
              pp.receipt_items_size AS profile_receipt_items_size,pp.receipt_footer_size AS profile_receipt_footer_size,pp.fonts AS profile_fonts,pp.uppercase_sections AS profile_uppercase_sections
       FROM printers p JOIN print_profiles pp ON pp.id=p.profile_id AND pp.event_id=p.event_id
       WHERE p.id=$1 AND p.event_id=$2`, [printerId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Stampante non trovata.' });
            return;
        }
        const printer = result.rows[0];
        const sample = { lines: [
                { text: 'TEST STAMPANTE', align: 'center', bold: true, section: 'header' },
                { text: printer.name, section: 'orderInfo' }, { text: `${printer.manufacturer} ${printer.model}`, section: 'orderInfo' },
                { text: 'Connessione LAN OK', section: 'items' }, { text: '' },
                { text: `Data: ${new Date().toLocaleString('it-IT')}`, section: 'footer' },
            ] };
        await (0, printerService_1.printDocument)(toPrinterConfig(printer), sample);
        res.json({ message: `Stampa di prova inviata a ${printer.name}.` });
    }
    catch (err) {
        res.status(502).json({ error: err.message || 'Invio della stampa di prova non riuscito.' });
    }
});
app.post('/api/admin/departments', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    if (!validDepartment(req.body)) {
        res.status(400).json({ error: 'Controlla nome, stampante e opzione coperti.' });
        return;
    }
    const { name, printer_id, print_covers } = req.body;
    try {
        const printer = await db_1.pool.query('SELECT id FROM printers WHERE id=$1 AND event_id=$2 AND is_active=TRUE', [Number(printer_id), eventId]);
        if (!printer.rowCount) {
            res.status(400).json({ error: 'Seleziona una stampante attiva.' });
            return;
        }
        const result = await db_1.pool.query(`INSERT INTO departments (event_id,name,printer_id,print_covers) VALUES ($1,$2,$3,$4) RETURNING id, name, printer_id, print_covers, is_active`, [eventId, name.trim(), Number(printer_id), print_covers]);
        io.emit('menu:updated');
        res.status(201).json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.put('/api/admin/departments/:id', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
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
        const printer = await db_1.pool.query('SELECT id FROM printers WHERE id=$1 AND event_id=$2 AND is_active=TRUE', [Number(printer_id), eventId]);
        if (!printer.rowCount) {
            res.status(400).json({ error: 'Seleziona una stampante attiva.' });
            return;
        }
        const result = await db_1.pool.query(`UPDATE departments SET name=$1, printer_id=$2, print_covers=$3 WHERE id=$4 AND event_id=$5
       RETURNING id, name, printer_id, print_covers, is_active`, [name.trim(), Number(printer_id), print_covers, departmentId, eventId]);
        if (!result.rowCount) {
            res.status(404).json({ error: 'Reparto non trovato.' });
            return;
        }
        await db_1.pool.query('UPDATE order_modes SET receipt_printer_id=$1 WHERE event_id=$2 AND receipt_replaces_department_id=$3', [Number(printer_id), eventId, departmentId]);
        io.emit('menu:updated');
        res.json(result.rows[0]);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
const reportFilters = (query) => {
    const eventId = Number(query.eventId);
    if (!Number.isInteger(eventId) || eventId <= 0)
        throw new Error('Seleziona una serata valida.');
    const clauses = ['o.event_id = $1', "o.status <> 'CANCELLED'"];
    const values = [eventId];
    if (query.userIds !== undefined && query.userIds !== 'all') {
        const raw = String(query.userIds).split(',').filter(Boolean);
        const userIds = raw.map(Number);
        if (userIds.some((id) => !Number.isInteger(id) || id <= 0))
            throw new Error('Filtro operatori non valido.');
        if (!userIds.length)
            clauses.push('FALSE');
        else {
            values.push(userIds);
            clauses.push(`o.user_id = ANY($${values.length}::integer[])`);
        }
    }
    for (const [key, op] of [['from', '>='], ['to', '<=']]) {
        if (query[key]) {
            const date = new Date(String(query[key]));
            if (Number.isNaN(date.getTime()))
                throw new Error('Intervallo temporale non valido.');
            values.push(date.toISOString());
            clauses.push(`o.created_at ${op} $${values.length}::timestamptz`);
        }
    }
    if (query.from && query.to && new Date(String(query.from)).getTime() > new Date(String(query.to)).getTime())
        throw new Error('La data iniziale deve precedere quella finale.');
    return { where: clauses.join(' AND '), values };
};
const loadReport = async (filters) => {
    const { where, values } = filters;
    const [kpi, payment, discounts, products, operators] = await Promise.all([
        db_1.pool.query(`SELECT COUNT(*)::integer AS order_count, COALESCE(SUM(o.covers),0)::integer AS covers,
                       COALESCE(SUM(o.gross_total),0)::numeric(12,2) AS gross_total,
                       COALESCE(SUM(o.discount_amount),0)::numeric(12,2) AS discount_total,
                       COALESCE(SUM(o.net_total),0)::numeric(12,2) AS net_total,
                       COALESCE(AVG(o.net_total),0)::numeric(12,2) AS average_ticket
                FROM orders o WHERE ${where}`, values),
        db_1.pool.query(`SELECT o.payment_method, COALESCE(SUM(o.net_total),0)::numeric(12,2) AS amount, COUNT(*)::integer AS orders
                FROM orders o WHERE ${where} GROUP BY o.payment_method`, values),
        db_1.pool.query(`SELECT o.discount_type, COALESCE(SUM(o.discount_amount),0)::numeric(12,2) AS amount, COUNT(*)::integer AS orders
                FROM orders o WHERE ${where} AND o.discount_type <> 'NONE' GROUP BY o.discount_type`, values),
        db_1.pool.query(`SELECT c.id AS category_id, c.name AS category_name, p.id AS product_id, oi.product_name,
                       oi.variation_name AS variation_name, SUM(oi.quantity)::integer AS quantity,
                       SUM(oi.quantity * (oi.unit_price + oi.variation_price))::numeric(12,2) AS gross_value, SUM(oi.quantity * oi.variation_price)::numeric(12,2) AS variation_value, p.stock_qty AS remaining_stock
                FROM order_items oi JOIN orders o ON o.id=oi.order_id
                JOIN products p ON p.id=oi.product_id JOIN categories c ON c.id=p.category_id
                LEFT JOIN product_variations v ON v.id=oi.variation_id
                WHERE ${where} GROUP BY c.id, c.name, p.id, oi.product_name, oi.variation_id, oi.variation_name, p.stock_qty
                ORDER BY c.name, oi.product_name, variation_name`, values),
        db_1.pool.query(`SELECT u.id AS user_id, u.name AS operator_name, COUNT(*)::integer AS order_count,
                       COALESCE(SUM(o.covers),0)::integer AS covers,
                       COALESCE(SUM(o.gross_total),0)::numeric(12,2) AS gross_total,
                       COALESCE(SUM(o.discount_amount),0)::numeric(12,2) AS discount_total,
                       COALESCE(SUM(o.net_total) FILTER (WHERE o.payment_method='CASH'),0)::numeric(12,2) AS cash_net,
                       COALESCE(SUM(o.net_total) FILTER (WHERE o.payment_method='POS'),0)::numeric(12,2) AS pos_net,
                       COALESCE(SUM(o.net_total) FILTER (WHERE o.payment_method='SATISPAY'),0)::numeric(12,2) AS satispay_net,
                       COALESCE(SUM(o.net_total) FILTER (WHERE o.payment_method='UNPAID'),0)::numeric(12,2) AS unpaid
                FROM orders o JOIN users u ON u.id=o.user_id WHERE ${where}
                GROUP BY u.id, u.name ORDER BY u.name`, values),
    ]);
    const payments = Object.fromEntries(payment.rows.map((row) => [row.payment_method, row]));
    const discountByType = Object.fromEntries(discounts.rows.map((row) => [row.discount_type, row]));
    const totals = kpi.rows[0];
    const paidNet = Number(payments.CASH?.amount ?? 0) + Number(payments.POS?.amount ?? 0) + Number(payments.SATISPAY?.amount ?? 0);
    return { totals: { ...totals, paid_net: paidNet, unpaid_net: Number(payments.UNPAID?.amount ?? 0) }, payments, discounts: discountByType, products: products.rows, operators: operators.rows };
};
app.get('/api/admin/reports/meta', requireAdmin, async (_req, res) => {
    try {
        const [events, users, printers] = await Promise.all([
            db_1.pool.query('SELECT id, name, is_active, opened_at, closed_at FROM events ORDER BY opened_at DESC, id DESC'),
            db_1.pool.query("SELECT id, name, role, is_active FROM users WHERE role='OPERATOR' ORDER BY name"),
            db_1.pool.query('SELECT p.id, p.name, p.event_id, e.name AS event_name FROM printers p JOIN events e ON e.id=p.event_id WHERE p.is_active=TRUE ORDER BY e.name,p.name'),
        ]);
        res.json({ events: events.rows, operators: users.rows, printers: printers.rows });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/admin/reports/summary', requireAdmin, async (req, res) => {
    try {
        res.json(await loadReport(reportFilters(req.query)));
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.post('/api/admin/reports/print', requireAdmin, async (req, res) => {
    const { type, printerId } = req.body;
    if (!['TOTALS', 'SHIFT'].includes(type) || !Number.isInteger(Number(printerId)) || Number(printerId) <= 0) {
        res.status(400).json({ error: 'Seleziona il tipo di report e una stampante valida.' });
        return;
    }
    if (req.body.showVariationDetails !== undefined && typeof req.body.showVariationDetails !== 'boolean') {
        res.status(400).json({ error: 'Opzione dettaglio variazioni non valida.' });
        return;
    }
    try {
        const filters = reportFilters(req.body);
        if (type === 'SHIFT' && !req.body.userIds) {
            res.status(400).json({ error: 'Per la chiusura turno seleziona almeno un operatore.' });
            return;
        }
        const printerResult = await db_1.pool.query(`SELECT p.*,pp.header_text AS profile_header_text,pp.footer_text AS profile_footer_text,
        pp.header_size AS profile_header_size,pp.order_info_size AS profile_order_info_size,
        pp.items_size AS profile_items_size,pp.footer_size AS profile_footer_size,
        pp.receipt_header_text AS profile_receipt_header_text,pp.receipt_footer_text AS profile_receipt_footer_text,
        pp.receipt_header_size AS profile_receipt_header_size,pp.receipt_order_info_size AS profile_receipt_order_info_size,
        pp.receipt_items_size AS profile_receipt_items_size,pp.receipt_footer_size AS profile_receipt_footer_size,pp.fonts AS profile_fonts,pp.uppercase_sections AS profile_uppercase_sections
      FROM printers p JOIN print_profiles pp ON pp.id=p.profile_id AND pp.event_id=p.event_id
      WHERE p.id=$1 AND p.event_id=$2 AND p.is_active=TRUE`, [Number(printerId), Number(req.body.eventId)]);
        if (!printerResult.rowCount) {
            res.status(400).json({ error: 'Stampante non trovata o inattiva.' });
            return;
        }
        const report = await loadReport(filters);
        const printer = printerResult.rows[0];
        const event = await db_1.pool.query('SELECT name FROM events WHERE id=$1', [Number(req.body.eventId)]);
        if (!event.rowCount) {
            res.status(404).json({ error: 'Sagra non trovata.' });
            return;
        }
        const money = (value) => `${Number(value ?? 0).toFixed(2).replace('.', ',')} EUR`;
        const document = { kind: 'INTERNAL', lines: [
                { text: type === 'SHIFT' ? 'RIEPILOGO OPERATORI' : 'TOTALI ATTUALI', section: 'header', bold: true, align: 'center' },
                { text: event.rows[0].name, bold: true, align: 'center' },
                { text: `Stampa: ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` },
                { text: '------------------------------------' },
            ] };
        const metric = (label, value) => {
            const gap = 36 - label.length - value.length;
            if (gap >= 1)
                document.lines.push({ text: `${label}${' '.repeat(gap)}${value}` });
            else
                document.lines.push({ text: label }, { text: value, align: 'right' });
        };
        const separator = () => document.lines.push({ text: '------------------------------------' });
        if (type === 'SHIFT') {
            const selectedIds = req.body.userIds === 'all' ? null : String(req.body.userIds).split(',').filter(Boolean).map(Number);
            const selectedOperators = await db_1.pool.query("SELECT id,name FROM users WHERE role='OPERATOR' AND ($1::integer[] IS NULL OR id=ANY($1::integer[])) ORDER BY name,id", [selectedIds]);
            const rows = new Map(report.operators.map((row) => [Number(row.user_id), row]));
            for (const operator of selectedOperators.rows) {
                const row = rows.get(Number(operator.id));
                document.lines.push({ text: operator.name, bold: true });
                metric('Ordini', String(row?.order_count ?? 0));
                metric('Sconti e omaggi', money(row?.discount_total));
                metric('Contanti', money(row?.cash_net));
                metric('POS', money(row?.pos_net));
                metric('Satispay', money(row?.satispay_net));
                separator();
            }
            metric('Ordini totali', String(report.totals.order_count));
            metric('Sconti e omaggi totali', money(report.totals.discount_total));
            metric('Contanti da versare', money(report.operators.reduce((sum, row) => sum + Number(row.cash_net), 0)));
            document.lines.push({ text: '' }, { text: 'Firma: ____________________' });
        }
        else {
            metric('Lordo', money(report.totals.gross_total));
            metric('Sconti e omaggi', money(report.totals.discount_total));
            for (const [kind, label] of [['FREE_DRINKS', 'Omaggio bere'], ['FREE_ALL', 'Omaggio totale'], ['PERCENTAGE', 'Sconto %']])
                metric(`  ${label}`, money(report.discounts[kind]?.amount));
            metric('Netto incassato', money(report.totals.paid_net));
            metric('Contanti', money(report.payments.CASH?.amount));
            metric('POS', money(report.payments.POS?.amount));
            metric('Satispay', money(report.payments.SATISPAY?.amount));
            metric('Da incassare', money(report.totals.unpaid_net));
            metric('Coperti', String(report.totals.covers));
            metric('Ordini', String(report.totals.order_count));
            separator();
            document.lines.push({ text: 'ARTICOLI', bold: true });
            const articles = new Map();
            for (const row of report.products) {
                const key = JSON.stringify([row.category_id, row.product_id, row.product_name, ...(req.body.showVariationDetails ? [row.variation_name] : [])]);
                const entry = articles.get(key) ?? { name: row.product_name, variation: req.body.showVariationDetails ? row.variation_name : '', quantity: 0, value: 0 };
                entry.quantity += Number(row.quantity);
                entry.value += Number(row.gross_value);
                articles.set(key, entry);
            }
            for (const row of articles.values()) {
                document.lines.push({ text: `${row.quantity}x ${row.name}`, section: 'items' });
                if (row.variation)
                    document.lines.push({ text: `  ${row.variation}`, section: 'items' });
                else if (req.body.showVariationDetails)
                    document.lines.push({ text: '  Senza variazione', section: 'items' });
                document.lines.push({ text: money(row.value), section: 'items', align: 'right' });
            }
        }
        await (0, printerService_1.printDocument)(toPrinterConfig(printer), document);
        res.json({ message: 'Report inviato alla stampante.' });
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// Applica il listino completo in un'unica transazione, dopo l'anteprima client.
app.post('/api/admin/products/import', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const rows = req.body?.rows;
    if (!eventId || !Array.isArray(rows) || rows.length < 1 || rows.length > 2000) {
        res.status(400).json({ error: 'Listino non valido o vuoto.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock($1, $2)', [73842, eventId]);
        const seen = new Set();
        let created = 0, updated = 0;
        for (const [index, row] of rows.entries()) {
            const code = typeof row.code === 'string' ? row.code.trim().toUpperCase() : '';
            if (!code || !validProduct(row) || seen.has(code))
                throw new Error(`Riga ${index + 2}: codice duplicato o dati non validi.`);
            seen.add(code);
            const target = await client.query('SELECT id FROM products WHERE event_id=$1 AND upper(btrim(code))=$2 FOR UPDATE', [eventId, code]);
            if (target.rowCount) {
                await client.query('SELECT id FROM product_variations WHERE product_id=$1 FOR UPDATE', [target.rows[0].id]);
                const version = await client.query(`SELECT md5(to_jsonb(p)::text || COALESCE((SELECT jsonb_agg(to_jsonb(pv) ORDER BY pv.id)::text FROM product_variations pv WHERE pv.product_id=p.id), '[]')) AS version FROM products p WHERE p.id=$1`, [target.rows[0].id]);
                if (row.expected_version !== version.rows[0].version)
                    throw new Error(`Riga ${index + 2}: articolo cambiato dopo l'anteprima. Ricarica il listino e ripeti l'importazione.`);
            }
            else if (row.expected_version !== null) {
                throw new Error(`Riga ${index + 2}: il listino è cambiato dopo l'anteprima. Ricaricalo e ripeti l'importazione.`);
            }
            const refs = await client.query(`SELECT 1 FROM categories c,departments d WHERE c.id=$1 AND c.event_id=$3 AND d.id=$2 AND d.event_id=$3`, [row.category_id, row.department_id, eventId]);
            if (!refs.rowCount)
                throw new Error(`Riga ${index + 2}: categoria o reparto non valido.`);
            let productId;
            if (target.rowCount) {
                productId = Number(target.rows[0].id);
                await client.query(`UPDATE products SET name=$1,price=$2,category_id=$3,department_id=$4,track_stock=$5,stock_qty=$6,variation_required=$7,is_active=$8,description=$11 WHERE id=$9 AND event_id=$10`, [row.name.trim(), row.price, row.category_id, row.department_id, row.track_stock, row.track_stock ? row.stock_qty : 0, row.variation_required, row.is_active, productId, eventId, row.description ?? '']);
                updated++;
            }
            else {
                const inserted = await client.query(`INSERT INTO products(event_id,code,name,price,category_id,department_id,track_stock,stock_qty,variation_required,is_active,description) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, [eventId, code, row.name.trim(), row.price, row.category_id, row.department_id, row.track_stock, row.track_stock ? row.stock_qty : 0, row.variation_required, row.is_active, row.description ?? '']);
                productId = Number(inserted.rows[0].id);
                created++;
            }
            await saveProductVariations(client, productId, row.variations.map((variation) => ({ ...variation, id: undefined })));
        }
        await client.query('COMMIT');
        io.emit('menu:updated');
        res.json({ created, updated });
    }
    catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: err.message || 'Importazione non riuscita.' });
    }
    finally {
        client.release();
    }
});
app.post('/api/admin/products', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    if (!validProduct(req.body)) {
        res.status(400).json({ error: 'Controlla i dati dell’articolo.' });
        return;
    }
    const { name, price, category_id, department_id, track_stock, stock_qty, variation_required, variations, is_active } = req.body;
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const result = await client.query(`INSERT INTO products (event_id,name,price,category_id,department_id,track_stock,stock_qty,variation_required,is_active,code,description)
       SELECT $1,$2,$3,c.id,d.id,$6,$7,$8,$9,NULLIF($10,''),$11 FROM categories c, departments d
       WHERE c.id=$4 AND c.event_id=$1 AND d.id=$5 AND d.event_id=$1 RETURNING *`, [eventId, name.trim(), price, category_id, department_id, track_stock, track_stock ? stock_qty : 0, variation_required, is_active !== false, (req.body.code ?? '').trim().toUpperCase(), req.body.description ?? '']);
        if (!result.rowCount)
            throw Object.assign(new Error('Categoria o reparto non valido per la sagra selezionata.'), { code: '23503' });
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
    const eventId = requestEventId(req);
    if (!eventId) {
        res.status(400).json({ error: 'Seleziona una sagra da gestire.' });
        return;
    }
    const productId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
        res.status(400).json({ error: 'Identificativo articolo non valido.' });
        return;
    }
    if (!validProduct(req.body)) {
        res.status(400).json({ error: 'Controlla i dati dell’articolo.' });
        return;
    }
    const { name, price, category_id, department_id, track_stock, stock_qty, variation_required, variations, is_active } = req.body;
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const result = await client.query(`UPDATE products p SET name=$1, price=$2, category_id=c.id, department_id=d.id,
       track_stock=$5, stock_qty=$6, variation_required=$7, is_active=$8, code=COALESCE(NULLIF($11,''),p.code), description=COALESCE($12,p.description)
       FROM categories c, departments d
       WHERE p.id=$9 AND p.event_id=$10 AND c.id=$3 AND c.event_id=$10 AND d.id=$4 AND d.event_id=$10 RETURNING p.*`, [name.trim(), price, category_id, department_id, track_stock, track_stock ? stock_qty : 0, variation_required, is_active !== false, productId, eventId, (req.body.code ?? '').trim().toUpperCase(), req.body.description ?? null]);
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
app.get('/api/admin/users/:id/kitchen-products', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const userId = Number(req.params.id);
    if (!eventId || !Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'Utente o sagra non valido.' });
        return;
    }
    try {
        const user = await db_1.pool.query("SELECT id FROM users WHERE id=$1 AND role='KITCHEN'", [userId]);
        if (!user.rowCount) {
            res.status(404).json({ error: 'Utente cucina non trovato.' });
            return;
        }
        const result = await db_1.pool.query(`SELECT p.id,p.name,c.name AS category_name,p.is_active,
      EXISTS (SELECT 1 FROM kitchen_user_products a WHERE a.event_id=p.event_id AND a.product_id=p.id AND a.user_id=$2) AS is_enabled
      FROM products p JOIN categories c ON c.id=p.category_id AND c.event_id=p.event_id
      WHERE p.event_id=$1 ORDER BY c.sort_order,c.name,p.sort_order,p.name`, [eventId, userId]);
        res.json({ products: result.rows });
    }
    catch {
        res.status(500).json({ error: 'Impossibile caricare gli articoli assegnabili.' });
    }
});
app.put('/api/admin/users/:id/kitchen-products', requireAdmin, async (req, res) => {
    const eventId = requestEventId(req);
    const userId = Number(req.params.id);
    const ids = req.body.productIds;
    if (!eventId || !Number.isInteger(userId) || userId <= 0 || !Array.isArray(ids) || ids.some((id) => !Number.isInteger(id) || Number(id) <= 0) || new Set(ids).size !== ids.length) {
        res.status(400).json({ error: 'Selezione articoli non valida.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const user = await client.query("SELECT id FROM users WHERE id=$1 AND role='KITCHEN' FOR UPDATE", [userId]);
        if (!user.rowCount)
            throw new Error('Utente cucina non trovato.');
        const event = await client.query('SELECT id FROM events WHERE id=$1', [eventId]);
        if (!event.rowCount)
            throw new Error('Sagra non trovata.');
        const products = await client.query('SELECT id FROM products WHERE event_id=$1 AND id=ANY($2::integer[])', [eventId, ids]);
        if (products.rowCount !== ids.length)
            throw new Error('Uno o più articoli non appartengono alla sagra selezionata.');
        await client.query('DELETE FROM kitchen_user_products WHERE event_id=$1 AND user_id=$2', [eventId, userId]);
        for (const id of ids)
            await client.query('INSERT INTO kitchen_user_products(event_id,user_id,product_id) VALUES ($1,$2,$3)', [eventId, userId, id]);
        await client.query('COMMIT');
        io.emit('kitchen:updated', { eventId });
        res.json({ success: true });
    }
    catch (error) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: error.message });
    }
    finally {
        client.release();
    }
});
app.get('/api/kitchen/queue', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    if (session.role !== 'KITCHEN') {
        res.status(403).json({ error: 'Accesso riservato alla cucina.' });
        return;
    }
    try {
        const event = await db_1.pool.query('SELECT id,name FROM events WHERE is_active=TRUE LIMIT 1');
        if (!event.rowCount) {
            res.status(409).json({ error: 'Nessuna sagra attiva al momento.' });
            return;
        }
        const eventId = event.rows[0].id;
        const products = await db_1.pool.query(`SELECT p.id,p.name,c.name AS category_name,c.color_hex,
      COALESCE(q.variants,'[]'::json) AS variants
      FROM kitchen_user_products a JOIN products p ON p.event_id=a.event_id AND p.id=a.product_id
      JOIN categories c ON c.event_id=p.event_id AND c.id=p.category_id
      LEFT JOIN LATERAL (SELECT json_agg(json_build_object('variationId',x.variation_id,'variationName',x.variation_name,'pending',x.pending) ORDER BY x.variation_name,x.variation_id) AS variants
        FROM (SELECT oi.variation_id,MAX(oi.variation_name) AS variation_name,SUM(oi.quantity-oi.delivered_quantity)::integer AS pending
          FROM order_items oi JOIN orders o ON o.id=oi.order_id AND o.event_id=oi.event_id
          WHERE oi.event_id=p.event_id AND oi.product_id=p.id AND o.status <> 'CANCELLED'
          GROUP BY oi.variation_id HAVING SUM(oi.quantity-oi.delivered_quantity)>0) x) q ON TRUE
      WHERE a.event_id=$1 AND a.user_id=$2 ORDER BY c.sort_order,c.name,p.sort_order,p.name`, [eventId, session.userId]);
        const lastDelivery = await db_1.pool.query(`SELECT d.id,p.name AS product_name,oi.variation_name FROM kitchen_deliveries d
      JOIN order_items oi ON oi.id=d.order_item_id JOIN orders o ON o.id=oi.order_id
      JOIN products p ON p.id=oi.product_id AND p.event_id=oi.event_id
      JOIN kitchen_user_products a ON a.product_id=oi.product_id AND a.event_id=oi.event_id AND a.user_id=d.user_id
      WHERE d.user_id=$1 AND oi.event_id=$2 AND d.undone_at IS NULL AND o.status <> 'CANCELLED' ORDER BY d.id DESC LIMIT 1`, [session.userId, eventId]);
        res.json({ eventId, eventName: event.rows[0].name, products: products.rows, lastDelivery: lastDelivery.rows[0] ?? null });
    }
    catch {
        res.status(500).json({ error: 'Impossibile caricare la coda cucina.' });
    }
});
app.post('/api/kitchen/deliver', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    if (session.role !== 'KITCHEN') {
        res.status(403).json({ error: 'Accesso riservato alla cucina.' });
        return;
    }
    const { eventId, productId, variationId } = req.body;
    if (![eventId, productId].every((id) => Number.isInteger(id) && id > 0) || !(variationId === null || (Number.isInteger(variationId) && variationId > 0))) {
        res.status(400).json({ error: 'Articolo o variazione non valida.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const item = await client.query(`SELECT oi.id FROM order_items oi JOIN orders o ON o.id=oi.order_id AND o.event_id=oi.event_id
      JOIN events e ON e.id=oi.event_id AND e.is_active=TRUE
      JOIN kitchen_user_products a ON a.event_id=oi.event_id AND a.product_id=oi.product_id AND a.user_id=$4
      WHERE oi.event_id=$1 AND oi.product_id=$2 AND oi.variation_id IS NOT DISTINCT FROM $3::integer
        AND o.status <> 'CANCELLED' AND oi.delivered_quantity < oi.quantity
      ORDER BY o.created_at,oi.id FOR UPDATE OF oi LIMIT 1`, [eventId, productId, variationId, session.userId]);
        if (!item.rowCount) {
            await client.query('ROLLBACK');
            res.status(409).json({ error: 'Nessuna unità da consegnare o articolo non assegnato.' });
            return;
        }
        await client.query('UPDATE order_items SET delivered_quantity=delivered_quantity+1 WHERE id=$1', [item.rows[0].id]);
        const delivery = await client.query('INSERT INTO kitchen_deliveries(order_item_id,user_id) VALUES ($1,$2) RETURNING id', [item.rows[0].id, session.userId]);
        await client.query('COMMIT');
        io.emit('kitchen:updated', { eventId });
        res.json({ deliveryId: delivery.rows[0].id });
    }
    catch {
        await client.query('ROLLBACK');
        res.status(500).json({ error: 'Impossibile registrare la consegna.' });
    }
    finally {
        client.release();
    }
});
app.post('/api/kitchen/deliveries/:id/undo', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    if (session.role !== 'KITCHEN') {
        res.status(403).json({ error: 'Accesso riservato alla cucina.' });
        return;
    }
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Consegna non valida.' });
        return;
    }
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        const delivery = await client.query(`SELECT d.id,d.order_item_id,oi.event_id FROM kitchen_deliveries d
      JOIN order_items oi ON oi.id=d.order_item_id JOIN orders o ON o.id=oi.order_id
      JOIN events e ON e.id=oi.event_id AND e.is_active=TRUE
      JOIN kitchen_user_products a ON a.event_id=oi.event_id AND a.product_id=oi.product_id AND a.user_id=$2
      WHERE d.id=$1 AND d.user_id=$2 AND d.undone_at IS NULL AND o.status <> 'CANCELLED' FOR UPDATE OF d,oi`, [id, session.userId]);
        if (!delivery.rowCount) {
            await client.query('ROLLBACK');
            res.status(409).json({ error: 'Consegna non più annullabile.' });
            return;
        }
        await client.query('UPDATE order_items SET delivered_quantity=delivered_quantity-1 WHERE id=$1 AND delivered_quantity>0', [delivery.rows[0].order_item_id]);
        await client.query('UPDATE kitchen_deliveries SET undone_at=NOW() WHERE id=$1', [id]);
        await client.query('COMMIT');
        io.emit('kitchen:updated', { eventId: delivery.rows[0].event_id });
        res.json({ success: true });
    }
    catch {
        await client.query('ROLLBACK');
        res.status(500).json({ error: 'Impossibile annullare la consegna.' });
    }
    finally {
        client.release();
    }
});
// 1. Endpoint Menu (Categorie e Prodotti attivi)
app.get('/api/menu', async (_req, res) => {
    try {
        const session = requestSession(_req);
        if (!session) {
            res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
            return;
        }
        if (session.role !== 'OPERATOR') {
            res.status(403).json({ error: 'Accesso riservato agli operatori.' });
            return;
        }
        const activeEvent = await db_1.pool.query('SELECT id,name FROM events WHERE is_active=TRUE LIMIT 1');
        if (!activeEvent.rowCount) {
            res.status(409).json({ error: 'Nessuna sagra attiva al momento.' });
            return;
        }
        const eventId = activeEvent.rows[0].id;
        const orderModes = await db_1.pool.query(`SELECT m.id,m.name,m.requires_table,m.requires_customer,m.requires_covers,m.requires_pager,m.sort_order,a.is_default
      FROM order_modes m JOIN user_order_modes a ON a.event_id=m.event_id AND a.order_mode_id=m.id
      WHERE m.event_id=$1 AND a.user_id=$2 AND m.is_active=TRUE ORDER BY m.sort_order,m.id`, [eventId, session.userId]);
        if (!orderModes.rowCount) {
            res.status(403).json({ error: 'Non hai modalità d’ordine abilitate per la sagra attiva. Chiedi all’amministratore di assegnartene una.' });
            return;
        }
        const permittedCategories = await db_1.pool.query(`SELECT c.id,c.name,c.color_hex,c.sort_order,c.is_beverage,
      (u.role='ADMIN' OR NOT COALESCE(s.restrict_to_assigned,FALSE) OR EXISTS (
        SELECT 1 FROM user_category_permissions p WHERE p.event_id=c.event_id AND p.user_id=u.id AND p.category_id=c.id
      )) AS is_enabled
      FROM categories c CROSS JOIN users u
      LEFT JOIN user_category_settings s ON s.event_id=c.event_id AND s.user_id=u.id
      WHERE c.event_id=$1 AND u.id=$2 AND u.is_active=TRUE ORDER BY c.sort_order,c.name`, [eventId, session.userId]);
        const categoryIds = permittedCategories.rows.filter((category) => category.is_enabled).map((category) => Number(category.id));
        const prodRes = await db_1.pool.query(`
      SELECT p.id, p.category_id, p.department_id, p.name, p.description, p.price, p.track_stock, p.stock_qty, p.variation_required,
             p.sort_order, p.is_active, c.is_beverage,
             COALESCE(json_agg(json_build_object('id', v.id, 'name', v.name, 'has_price', v.has_price, 'price_delta', v.price_delta)
               ORDER BY v.sort_order, v.id) FILTER (WHERE v.id IS NOT NULL AND v.is_active), '[]'::json) AS variations
      FROM products p 
      JOIN categories c ON p.category_id = c.id 
      LEFT JOIN product_variations v ON v.product_id = p.id
      WHERE p.is_active = TRUE AND p.event_id=$1 AND p.category_id=ANY($2::integer[])
      GROUP BY p.id, c.is_beverage ORDER BY p.sort_order ASC
    `, [eventId, categoryIds]);
        const categories = permittedCategories.rows.filter((category) => category.is_enabled);
        res.json({ eventId, eventName: activeEvent.rows[0].name, categories, products: prodRes.rows, orderModes: orderModes.rows });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/printers/status', async (req, res) => {
    if (!requestSession(req)) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    try {
        const activeEvent = await db_1.pool.query('SELECT id FROM events WHERE is_active=TRUE LIMIT 1');
        if (!activeEvent.rowCount) {
            res.json([]);
            return;
        }
        const eventId = Number(activeEvent.rows[0].id);
        let statuses = printerHealthMonitor.getCurrent();
        const needsRefresh = statuses.length === 0 || statuses.some((status) => status.eventId !== eventId || Date.now() - Date.parse(status.checkedAt) > 30_000);
        if (needsRefresh)
            statuses = await printerHealthMonitor.checkNow();
        res.json(statuses.filter((status) => status.eventId === eventId));
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Impossibile leggere lo stato delle stampanti.' });
    }
});
// 2. Endpoint Storico Ordini dell'Operatore per la serata attiva
app.get('/api/orders/my', async (req, res) => {
    try {
        const session = requestSession(req);
        if (!session) {
            res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
            return;
        }
        if (session.role !== 'OPERATOR') {
            res.status(403).json({ error: 'Lo storico ordini è riservato agli operatori.' });
            return;
        }
        const ordRes = await db_1.pool.query(`SELECT o.*,
              COALESCE(item_rows.items, '[]'::json) AS items
       FROM orders o
       JOIN events e ON o.event_id = e.id
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'product_name', oi.product_name,
           'quantity', oi.quantity,
           'unit_price', oi.unit_price + oi.variation_price,
           'is_beverage', oi.is_beverage,
           'variation_name', oi.variation_name
         ) ORDER BY oi.id) AS items
         FROM order_items oi
         LEFT JOIN product_variations pv ON pv.id = oi.variation_id
         WHERE oi.order_id = o.id AND oi.event_id = o.event_id
       ) item_rows ON TRUE
       WHERE e.is_active = TRUE AND o.user_id = $1
       ORDER BY o.created_at DESC`, [session.userId]);
        res.json(ordRes.rows);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/orders/:id/reprint', async (req, res) => {
    const session = requestSession(req);
    if (!session) {
        res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
        return;
    }
    if (session.role !== 'OPERATOR') {
        res.status(403).json({ error: 'La ristampa è riservata agli operatori.' });
        return;
    }
    const orderId = Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
        res.status(400).json({ error: 'Identificativo ordine non valido.' });
        return;
    }
    const client = await db_1.pool.connect();
    let clientReleased = false;
    try {
        const order = await client.query(`SELECT o.id, o.daily_number FROM orders o JOIN events e ON e.id=o.event_id
      WHERE o.id=$1 AND o.user_id=$2 AND e.is_active=TRUE`, [orderId, session.userId]);
        if (!order.rowCount) {
            res.status(404).json({ error: 'Ordine non trovato nella sagra attiva.' });
            return;
        }
        const originals = await client.query(`SELECT pj.department_id,pj.preview_text,pj.document_json,d.name AS department_name,
        pj.printer_id, pj.job_type,
        p.name AS printer_name,p.manufacturer,p.model,p.printer_ip,p.printer_port,p.codepage_byte,p.enable_buzzer,
        pp.header_text AS profile_header_text,pp.footer_text AS profile_footer_text,
        pp.header_size AS profile_header_size,pp.order_info_size AS profile_order_info_size,
        pp.items_size AS profile_items_size,pp.footer_size AS profile_footer_size,
        pp.receipt_header_text AS profile_receipt_header_text,pp.receipt_footer_text AS profile_receipt_footer_text,
        pp.receipt_header_size AS profile_receipt_header_size,pp.receipt_order_info_size AS profile_receipt_order_info_size,
        pp.receipt_items_size AS profile_receipt_items_size,pp.receipt_footer_size AS profile_receipt_footer_size,pp.fonts AS profile_fonts,pp.uppercase_sections AS profile_uppercase_sections
      FROM print_jobs pj
      LEFT JOIN departments d ON d.id=pj.department_id AND d.is_active=TRUE
      JOIN printers p ON p.id=pj.printer_id AND p.is_active=TRUE
      JOIN print_profiles pp ON pp.id=p.profile_id AND pp.event_id=p.event_id
      WHERE pj.order_id=$1 AND pj.job_type IN ('ORDER_TICKET','CUSTOMER_RECEIPT') AND pj.is_reprint=FALSE
      ORDER BY CASE WHEN pj.job_type='ORDER_TICKET' THEN 0 ELSE 1 END,d.name`, [orderId]);
        if (!originals.rowCount) {
            res.status(409).json({ error: 'Non ci sono comande di reparto ristampabili per questo ordine.' });
            return;
        }
        const jobs = originals.rows.map((row) => {
            const document = row.document_json;
            document.lines.unshift({ text: '*** RISTAMPA ***', align: 'center', bold: true });
            const previewText = document.lines.map((line) => line.text).join('\n');
            const config = toPrinterConfig(row);
            return {
                departmentId: row.department_id,
                departmentName: row.department_name ?? 'Riepilogo cliente',
                jobType: row.job_type,
                printerId: row.printer_id,
                config,
                document,
                buffer: (0, printerService_1.buildPrinterBuffer)(config, document),
                previewText,
            };
        });
        await client.query('BEGIN');
        const jobIds = [];
        for (const job of jobs) {
            const result = await client.query(`INSERT INTO print_jobs (order_id,department_id,printer_id,job_type,raw_payload,preview_text,document_json,is_reprint)
        VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) RETURNING id`, [orderId, job.departmentId, job.printerId, job.jobType, job.buffer, job.previewText, JSON.stringify(job.document)]);
            jobIds.push(result.rows[0].id);
        }
        await client.query('COMMIT');
        client.release();
        clientReleased = true;
        const outcomes = [];
        for (let index = 0; index < jobs.length; index += 1) {
            const job = jobs[index];
            try {
                await (0, printerService_1.sendPrinterBuffer)(job.config, job.buffer);
                await db_1.pool.query("UPDATE print_jobs SET status='PRINTED',printed_at=NOW() WHERE id=$1", [jobIds[index]]);
                outcomes.push({ department: job.departmentName, ok: true });
            }
            catch (error) {
                await db_1.pool.query("UPDATE print_jobs SET status='FAILED',error_message=$2 WHERE id=$1", [jobIds[index], error.message]);
                io.emit('print:failed', { orderId, dailyNumber: order.rows[0].daily_number, error: error.message });
                outcomes.push({ department: job.departmentName, ok: false });
            }
        }
        const failed = outcomes.filter((outcome) => !outcome.ok);
        if (failed.length) {
            res.status(502).json({ error: `Ristampa parziale: ${outcomes.length - failed.length} reparti inviati, ${failed.length} in errore.`, outcomes });
            return;
        }
        res.json({ message: 'Comanda inviata alle stampanti di reparto.', outcomes });
    }
    catch (err) {
        try {
            await client.query('ROLLBACK');
        }
        catch { /* transazione già conclusa */ }
        res.status(500).json({ error: err.message || 'Impossibile ristampare la comanda.' });
    }
    finally {
        if (!clientReleased)
            client.release();
    }
});
// 3. Endpoint Creazione Ordine, Sconti, Scalo Giacenze e Stampa Custom
app.post('/api/orders', async (req, res) => {
    try {
        const session = requestSession(req);
        if (!session) {
            res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
            return;
        }
        if (session.role !== 'OPERATOR' || session.userId !== Number(req.body.userId)) {
            res.status(403).json({ error: 'Non sei autorizzato a inviare questo ordine.' });
            return;
        }
        await withUserLock(session.userId, async () => {
            if (!requestSession(req)) {
                res.status(401).json({ error: 'Sessione scaduta. Accedi di nuovo.' });
                return;
            }
            const result = await (0, orderService_1.createOrderTransaction)(req.body, io);
            res.status(201).json(result);
        });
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
printerHealthMonitor.start();
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Sagra attivo su http://0.0.0.0:${PORT}`);
});
