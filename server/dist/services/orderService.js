"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrderTransaction = createOrderTransaction;
const db_1 = require("../db");
const printerService_1 = require("./printerService");
async function createOrderTransaction(input, io) {
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        // 1. Recupera evento attivo
        const eventRes = await client.query('SELECT id FROM events WHERE is_active = TRUE LIMIT 1');
        if (eventRes.rowCount === 0)
            throw new Error('Nessuna serata attiva configurata.');
        const eventId = eventRes.rows[0].id;
        if (!Number.isInteger(input.orderModeId) || input.orderModeId <= 0)
            throw new Error('Seleziona una modalità d’ordine.');
        const modeResult = await client.query(`SELECT m.* FROM order_modes m
      JOIN user_order_modes a ON a.event_id=m.event_id AND a.order_mode_id=m.id AND a.user_id=$2
      WHERE m.event_id=$1 AND m.id=$3 AND m.is_active=TRUE`, [eventId, input.userId, input.orderModeId]);
        if (!modeResult.rowCount)
            throw new Error('Non sei abilitato a usare questa modalità d’ordine.');
        const orderMode = modeResult.rows[0];
        const tableNumber = orderMode.requires_table ? input.tableNumber?.trim() || null : null;
        const customerName = orderMode.requires_customer ? input.customerName?.trim() || null : null;
        const covers = orderMode.requires_covers ? input.covers : 0;
        const pickupCode = orderMode.requires_pager ? input.pickupCode?.trim() || null : null;
        if (orderMode.requires_table && (!tableNumber || !/^\d{1,20}$/.test(tableNumber)))
            throw new Error('Inserisci un numero del tavolo valido.');
        if (orderMode.requires_customer && (!customerName || customerName.length > 80))
            throw new Error('Inserisci un nome cliente valido (massimo 80 caratteri).');
        if (orderMode.requires_covers && (!Number.isInteger(covers) || covers < 0))
            throw new Error('Inserisci un numero di coperti valido (zero o superiore).');
        if (orderMode.requires_pager && (!pickupCode || !/^\d{1,12}$/.test(pickupCode)))
            throw new Error('Inserisci un numero cercapersone valido, composto da 1 a 12 cifre.');
        const categorySettings = await client.query('SELECT restrict_to_assigned FROM user_category_settings WHERE event_id=$1 AND user_id=$2', [eventId, input.userId]);
        const restrictCategories = Boolean(categorySettings.rows[0]?.restrict_to_assigned);
        const allowedCategoryIds = restrictCategories ? new Set((await client.query('SELECT category_id FROM user_category_permissions WHERE event_id=$1 AND user_id=$2', [eventId, input.userId])).rows.map((row) => Number(row.category_id))) : null;
        // 2. Recupera nome operatore
        const userRes = await client.query('SELECT name FROM users WHERE id = $1', [input.userId]);
        const operatorName = userRes.rows[0]?.name || 'Operatore';
        // 3. Blocca e verifica giacenze + calcola totali
        let grossTotal = 0;
        let beverageTotal = 0;
        const processedItems = [];
        const updatedStocks = [];
        for (const item of input.items) {
            const prodRes = await client.query(`SELECT p.id, p.name, p.price, p.track_stock, p.stock_qty, p.variation_required, p.department_id, p.category_id,
                c.is_beverage, d.name AS dept_name, pr.manufacturer, pr.model,
                pr.printer_ip, pr.printer_port, pr.codepage_byte, pr.enable_buzzer, d.print_covers,
                pp.header_text, pp.footer_text, pp.header_size, pp.order_info_size, pp.items_size, pp.footer_size
         FROM products p
         JOIN categories c ON p.category_id = c.id
         JOIN departments d ON p.department_id = d.id
         JOIN printers pr ON pr.id = d.printer_id
         JOIN print_profiles pp ON pp.id=pr.profile_id AND pp.event_id=pr.event_id
         WHERE p.id = $1 AND p.event_id = $2 FOR UPDATE OF p`, [item.productId, eventId]);
            if (prodRes.rowCount === 0)
                throw new Error(`Prodotto ID ${item.productId} non trovato.`);
            const prod = prodRes.rows[0];
            if (allowedCategoryIds && !allowedCategoryIds.has(Number(prod.category_id)))
                throw new Error(`Non sei abilitato alla categoria dell’articolo ${prod.name}.`);
            if (!Number.isInteger(item.quantity) || item.quantity < 1)
                throw new Error(`Quantità non valida per: ${prod.name}`);
            if (prod.variation_required && (item.variationId === undefined || item.variationId === null))
                throw new Error(`Seleziona una variazione per: ${prod.name}.`);
            let variationId = null;
            let variationName = '';
            if (item.variationId !== undefined && item.variationId !== null) {
                if (!Number.isInteger(item.variationId) || item.variationId <= 0)
                    throw new Error(`Variazione non valida per: ${prod.name}`);
                const variationRes = await client.query(`SELECT id, name FROM product_variations
           WHERE id = $1 AND product_id = $2 AND is_active = TRUE FOR SHARE`, [item.variationId, prod.id]);
                if (!variationRes.rowCount)
                    throw new Error(`Variazione non valida per: ${prod.name}`);
                variationId = variationRes.rows[0].id;
                variationName = variationRes.rows[0].name;
            }
            if (prod.track_stock && prod.stock_qty < item.quantity) {
                throw new Error(`Giacenza esaurita per: ${prod.name} (rimasti: ${prod.stock_qty})`);
            }
            if (prod.track_stock) {
                const newQty = prod.stock_qty - item.quantity;
                await client.query('UPDATE products SET stock_qty = $1 WHERE id = $2', [newQty, prod.id]);
                updatedStocks.push({ productId: prod.id, stockQty: newQty });
            }
            const lineTotal = Number(prod.price) * item.quantity;
            grossTotal += lineTotal;
            if (prod.is_beverage)
                beverageTotal += lineTotal;
            processedItems.push({ ...prod, quantity: item.quantity, variationId, variationName });
        }
        // 4. Calcolo Sconto
        let discountAmount = 0;
        const perc = input.discountPercentage || 0;
        if (input.discountType === 'FREE_DRINKS') {
            discountAmount = beverageTotal;
        }
        else if (input.discountType === 'FREE_ALL') {
            discountAmount = grossTotal;
        }
        else if (input.discountType === 'PERCENTAGE') {
            discountAmount = Math.round(grossTotal * (perc / 100) * 100) / 100;
        }
        const netTotal = Math.max(0, Math.round((grossTotal - discountAmount) * 100) / 100);
        // 5. Progressivo giornaliero
        const numRes = await client.query('SELECT COALESCE(MAX(daily_number), 0) + 1 AS next_num FROM orders WHERE event_id = $1', [eventId]);
        const dailyNumber = numRes.rows[0].next_num;
        // 6. Inserimento Testata Ordine
        const orderRes = await client.query(`INSERT INTO orders (
        event_id, user_id, order_mode_id, order_mode_name, pickup_code, daily_number, table_number, customer_name, covers,
        gross_total, discount_type, discount_percentage, discount_amount, discount_reason,
        net_total, payment_method, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'SENT') RETURNING id, created_at`, [
            eventId, input.userId, orderMode.id, orderMode.name, pickupCode, dailyNumber, tableNumber, customerName, covers,
            grossTotal, input.discountType, perc, discountAmount, input.discountReason || null,
            netTotal, input.paymentMethod
        ]);
        const orderId = orderRes.rows[0].id;
        const timeStr = new Date(orderRes.rows[0].created_at).toLocaleTimeString('it-IT', {
            hour: '2-digit',
            minute: '2-digit',
        });
        // 7. Inserimento Righe e Raggruppamento per Reparto
        const itemsByDept = new Map();
        for (const item of processedItems) {
            await client.query(`INSERT INTO order_items (event_id, order_id, product_id, department_id, product_name, unit_price, quantity,
          is_beverage, variation_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [eventId, orderId, item.id, item.department_id, item.name, item.price, item.quantity, item.is_beverage, item.variationId]);
            if (!itemsByDept.has(item.department_id))
                itemsByDept.set(item.department_id, []);
            itemsByDept.get(item.department_id).push(item);
        }
        // 8. Creazione Job di Stampa per Reparto
        const jobsToPrint = [];
        for (const [deptId, deptItems] of itemsByDept.entries()) {
            const deptInfo = deptItems[0];
            const document = { lines: [
                    { text: `=== ${deptInfo.dept_name.toUpperCase()} ===`, align: 'center', bold: true, section: 'header' },
                    { text: `SERVIZIO: ${orderMode.name.toUpperCase()}`, size: 'double', section: 'orderInfo' },
                ] };
            if (tableNumber)
                document.lines.push({ text: `TAVOLO: ${tableNumber}`, size: 'double', section: 'orderInfo' });
            if (customerName)
                document.lines.push({ text: `CLIENTE: ${customerName.toUpperCase()}`, size: 'double', section: 'orderInfo' });
            if (orderMode.requires_pager && pickupCode)
                document.lines.push({ text: `CERCAPERSONE: ${pickupCode}`, size: 'double', section: 'orderInfo' });
            if (deptInfo.print_covers && orderMode.requires_covers)
                document.lines.push({ text: `COPERTI: ${covers}`, size: 'double', section: 'orderInfo' });
            document.lines.push({ text: '------------------------------------------------' }, { text: `Ordine #${dailyNumber} | Op: ${operatorName} | ${timeStr}` }, { text: '------------------------------------------------' });
            for (const it of deptItems) {
                document.lines.push({ text: `${it.quantity}x ${it.name}`, bold: true, size: 'doubleHeight', section: 'items' });
                if (it.variationName)
                    document.lines.push({ text: `   >> VARIAZIONE: ${it.variationName}`, section: 'items' });
            }
            const previewText = document.lines.map((line) => line.text).join('\n');
            const printerConfig = {
                manufacturer: deptInfo.manufacturer, model: deptInfo.model,
                printer_ip: deptInfo.printer_ip, printer_port: deptInfo.printer_port,
                codepage_byte: deptInfo.codepage_byte, enable_buzzer: deptInfo.enable_buzzer,
                profile: {
                    header_text: deptInfo.header_text, footer_text: deptInfo.footer_text,
                    header_size: deptInfo.header_size, order_info_size: deptInfo.order_info_size,
                    items_size: deptInfo.items_size, footer_size: deptInfo.footer_size,
                },
            };
            const rawBuffer = (0, printerService_1.buildPrinterBuffer)(printerConfig, document);
            const jobRes = await client.query(`INSERT INTO print_jobs (order_id, department_id, job_type, raw_payload, preview_text, document_json)
         VALUES ($1, $2, 'ORDER_TICKET', $3, $4, $5) RETURNING id`, [orderId, deptId, rawBuffer, previewText, JSON.stringify(document)]);
            jobsToPrint.push({
                jobId: jobRes.rows[0].id,
                config: printerConfig,
                buffer: rawBuffer,
            });
        }
        await client.query('COMMIT');
        // 9. Aggiornamento Real-Time via Socket.io
        if (updatedStocks.length > 0)
            io.emit('stock:updated', updatedStocks);
        io.emit('order:created', { orderId, dailyNumber, tableNumber });
        // 10. Invio asincrono tramite il driver associato a marca e modello
        for (const job of jobsToPrint) {
            (0, printerService_1.sendPrinterBuffer)(job.config, job.buffer)
                .then(() => db_1.pool.query("UPDATE print_jobs SET status = 'PRINTED', printed_at = NOW() WHERE id = $1", [job.jobId]))
                .catch((err) => {
                db_1.pool.query("UPDATE print_jobs SET status = 'FAILED', error_message = $1 WHERE id = $2", [err.message, job.jobId]);
                io.emit('print:failed', { orderId, dailyNumber, error: err.message });
            });
        }
        return { orderId, dailyNumber, grossTotal, discountAmount, netTotal };
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
}
