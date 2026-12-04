"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrderTransaction = createOrderTransaction;
const db_1 = require("../db");
const customPrinter_1 = require("./customPrinter");
async function createOrderTransaction(input, io) {
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        // 1. Recupera evento attivo
        const eventRes = await client.query('SELECT id FROM events WHERE is_active = TRUE LIMIT 1');
        if (eventRes.rowCount === 0)
            throw new Error('Nessuna serata attiva configurata.');
        const eventId = eventRes.rows[0].id;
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
                c.is_beverage, d.name AS dept_name, pr.printer_ip, pr.printer_port,
                pr.codepage_byte, pr.enable_buzzer, d.print_covers
         FROM products p
         JOIN categories c ON p.category_id = c.id
         JOIN departments d ON p.department_id = d.id
         JOIN printers pr ON pr.id = d.printer_id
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
        event_id, user_id, daily_number, table_number, customer_name, covers,
        gross_total, discount_type, discount_percentage, discount_amount, discount_reason,
        net_total, payment_method, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'SENT') RETURNING id, created_at`, [
            eventId, input.userId, dailyNumber, input.tableNumber, input.customerName, input.covers,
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
            let ticket = `${customPrinter_1.CUSTOM_CMD.ALIGN_CENTER}${customPrinter_1.CUSTOM_CMD.BOLD_ON}=== ${deptInfo.dept_name.toUpperCase()} ===${customPrinter_1.CUSTOM_CMD.BOLD_OFF}\n`;
            ticket += `${customPrinter_1.CUSTOM_CMD.ALIGN_LEFT}${customPrinter_1.CUSTOM_CMD.DOUBLE_SIZE}`;
            ticket += `TAVOLO: ${input.tableNumber}\n`;
            ticket += `CLIENTE: ${input.customerName.toUpperCase()}\n`;
            if (deptInfo.print_covers) {
                ticket += `COPERTI: ${input.covers}\n`;
            }
            ticket += `${customPrinter_1.CUSTOM_CMD.NORMAL_SIZE}------------------------------------------------\n`;
            ticket += `Ordine #${dailyNumber} | Op: ${operatorName} | ${timeStr}\n`;
            ticket += `------------------------------------------------\n`;
            for (const it of deptItems) {
                ticket += `${customPrinter_1.CUSTOM_CMD.DOUBLE_HEIGHT}${customPrinter_1.CUSTOM_CMD.BOLD_ON}${it.quantity}x ${it.name}${customPrinter_1.CUSTOM_CMD.BOLD_OFF}${customPrinter_1.CUSTOM_CMD.NORMAL_SIZE}\n`;
                if (it.variationName) {
                    ticket += `   >> VARIAZIONE: ${it.variationName}\n`;
                }
            }
            const rawBuffer = (0, customPrinter_1.buildCustomTicketBuffer)(ticket, deptInfo.codepage_byte, deptInfo.enable_buzzer);
            const jobRes = await client.query(`INSERT INTO print_jobs (order_id, department_id, job_type, raw_payload, preview_text)
         VALUES ($1, $2, 'ORDER_TICKET', $3, $4) RETURNING id`, [orderId, deptId, rawBuffer, ticket]);
            jobsToPrint.push({
                jobId: jobRes.rows[0].id,
                ip: deptInfo.printer_ip,
                port: deptInfo.printer_port,
                buffer: rawBuffer,
            });
        }
        await client.query('COMMIT');
        // 9. Aggiornamento Real-Time via Socket.io
        if (updatedStocks.length > 0)
            io.emit('stock:updated', updatedStocks);
        io.emit('order:created', { orderId, dailyNumber, tableNumber: input.tableNumber });
        // 10. Invio asincrono alle stampanti Custom LAN
        for (const job of jobsToPrint) {
            (0, customPrinter_1.sendToCustomPrinter)(job.ip, job.port, job.buffer)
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
