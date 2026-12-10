"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrderTransaction = createOrderTransaction;
const db_1 = require("../db");
const crypto_1 = require("crypto");
const printerService_1 = require("./printerService");
async function createOrderTransaction(input, io) {
    const client = await db_1.pool.connect();
    try {
        await client.query('BEGIN');
        // 1. Recupera evento attivo
        const eventRes = await client.query('SELECT id FROM events WHERE is_active = TRUE LIMIT 1 FOR SHARE');
        if (eventRes.rowCount === 0)
            throw new Error('Nessuna serata attiva configurata.');
        const eventId = eventRes.rows[0].id;
        if (typeof input.draftId !== 'string' || !/^[a-f0-9]{32}$/.test(input.draftId))
            throw new Error('Identificativo bozza non valido.');
        const existing = await client.query('SELECT id,user_id,event_id,daily_number,gross_total,discount_amount,net_total FROM orders WHERE client_draft_id=$1', [input.draftId]);
        if (existing.rowCount) {
            const order = existing.rows[0];
            if (Number(order.user_id) !== input.userId || Number(order.event_id) !== Number(eventId))
                throw new Error('Bozza non valida per questo utente o sagra.');
            await client.query('ROLLBACK');
            return { orderId: order.id, dailyNumber: order.daily_number, grossTotal: Number(order.gross_total), discountAmount: Number(order.discount_amount), netTotal: Number(order.net_total), alreadyConfirmed: true };
        }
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
        const userRes = await client.query('SELECT name,cash_change_enabled FROM users WHERE id = $1', [input.userId]);
        const operatorName = userRes.rows[0]?.name || 'Operatore';
        // 3. Blocca e verifica giacenze + calcola totali
        let grossTotal = 0;
        let beverageTotal = 0;
        const processedItems = [];
        const updatedStocks = [];
        for (const item of input.items) {
            const prodRes = await client.query(`SELECT p.id, p.name, p.price, p.track_stock, p.stock_qty, p.variation_required, p.department_id, p.category_id,
                c.is_beverage, d.name AS dept_name, d.printer_id, pr.name AS printer_name, pr.manufacturer, pr.model,
                pr.printer_ip, pr.printer_port, pr.codepage_byte, pr.enable_buzzer, d.print_covers,
                pp.header_text, pp.footer_text, pp.header_size, pp.order_info_size, pp.items_size, pp.footer_size,
                pp.receipt_header_text, pp.receipt_footer_text, pp.receipt_header_size, pp.receipt_order_info_size, pp.receipt_items_size, pp.receipt_footer_size, pp.fonts, pp.visible_fields, pp.uppercase_sections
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
            let variationPrice = 0;
            if (item.variationId !== undefined && item.variationId !== null) {
                if (!Number.isInteger(item.variationId) || item.variationId <= 0)
                    throw new Error(`Variazione non valida per: ${prod.name}`);
                const variationRes = await client.query(`SELECT id, name, price_delta FROM product_variations
           WHERE id = $1 AND product_id = $2 AND is_active = TRUE FOR SHARE`, [item.variationId, prod.id]);
                if (!variationRes.rowCount)
                    throw new Error(`Variazione non valida per: ${prod.name}`);
                variationId = variationRes.rows[0].id;
                variationName = variationRes.rows[0].name;
                variationPrice = Number(variationRes.rows[0].price_delta);
            }
            if (prod.track_stock && prod.stock_qty < item.quantity) {
                throw new Error(`Giacenza esaurita per: ${prod.name} (rimasti: ${prod.stock_qty})`);
            }
            if (prod.track_stock) {
                const newQty = prod.stock_qty - item.quantity;
                await client.query('UPDATE products SET stock_qty = $1 WHERE id = $2', [newQty, prod.id]);
                updatedStocks.push({ productId: prod.id, stockQty: newQty });
            }
            const lineTotal = (Number(prod.price) + variationPrice) * item.quantity;
            grossTotal += lineTotal;
            if (prod.is_beverage)
                beverageTotal += lineTotal;
            processedItems.push({ ...prod, quantity: item.quantity, variationId, variationName, variationPrice });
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
        if (input.paymentMethod === 'SATISPAY') {
            const config = await client.query('SELECT satispay_enabled,satispay_qr FROM events WHERE id=$1 FOR SHARE', [eventId]);
            const row = config.rows[0];
            if (!row?.satispay_enabled || !row.satispay_qr)
                throw new Error('Satispay non è configurato per la sagra attiva.');
            if (netTotal > 0 && (input.satispayConfirmed !== true || input.satispayEventId !== Number(eventId) || input.satispayQrHash !== (0, crypto_1.createHash)('sha256').update(row.satispay_qr).digest('hex') || input.satispayAmountCents !== Math.round(netTotal * 100)))
                throw new Error('La configurazione o il totale sono cambiati: verifica nuovamente il pagamento Satispay.');
        }
        if (userRes.rows[0]?.cash_change_enabled && input.paymentMethod === 'CASH' && netTotal > 0) {
            if (!Number.isInteger(input.cashReceivedCents) || Number(input.cashReceivedCents) < Math.round(netTotal * 100)) {
                throw new Error('L’importo ricevuto deve coprire il totale dell’ordine.');
            }
        }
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
        await client.query('UPDATE orders SET client_draft_id=$1 WHERE id=$2', [input.draftId, orderId]);
        const timeStr = new Date(orderRes.rows[0].created_at).toLocaleTimeString('it-IT', {
            hour: '2-digit',
            minute: '2-digit',
        });
        // 7. Inserimento Righe e Raggruppamento per Reparto
        const itemsByDept = new Map();
        for (const item of processedItems) {
            await client.query(`INSERT INTO order_items (event_id, order_id, product_id, department_id, product_name, unit_price, quantity,
          is_beverage, variation_id, variation_name, variation_price)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [eventId, orderId, item.id, item.department_id, item.name, item.price, item.quantity, item.is_beverage, item.variationId, item.variationName, item.variationPrice]);
            if (!itemsByDept.has(item.department_id))
                itemsByDept.set(item.department_id, []);
            itemsByDept.get(item.department_id).push(item);
        }
        // 8. Creazione Job di Stampa per Reparto
        const jobsToPrint = [];
        for (const [deptId, deptItems] of itemsByDept.entries()) {
            const deptInfo = deptItems[0];
            if (Number(orderMode.receipt_replaces_department_id) === deptId)
                continue;
            const visible = deptInfo.visible_fields?.internal ?? {};
            const document = { kind: 'INTERNAL', lines: [
                    { text: `=== ${deptInfo.dept_name} ===`, align: 'center', bold: true, section: 'header' },
                    ...(visible.service !== false ? [{ text: `SERVIZIO: ${orderMode.name}`, size: 'double', section: 'orderInfo' }] : []),
                ] };
            if (tableNumber && visible.table !== false)
                document.lines.push({ text: `TAVOLO: ${tableNumber}`, size: 'double', section: 'orderInfo' });
            if (customerName && visible.customer !== false)
                document.lines.push({ text: `CLIENTE: ${customerName}`, size: 'double', section: 'orderInfo' });
            if (orderMode.requires_pager && pickupCode && visible.pager !== false)
                document.lines.push({ text: `CERCAPERSONE: ${pickupCode}`, size: 'double', section: 'orderInfo' });
            if (deptInfo.print_covers && orderMode.requires_covers && visible.covers !== false)
                document.lines.push({ text: `COPERTI: ${covers}`, size: 'double', section: 'orderInfo' });
            document.lines.push({ text: '------------------------------------------' }, { text: [visible.orderNumber !== false ? `Ordine #${dailyNumber}` : '', visible.operator !== false ? `Op: ${operatorName}` : '', visible.time !== false ? timeStr : ''].filter(Boolean).join(' | ') }, { text: '------------------------------------------' });
            for (const it of deptItems) {
                document.lines.push({ text: `${it.quantity}x ${it.name}`, bold: true, size: 'doubleHeight', section: 'items' });
                if (it.variationName)
                    document.lines.push({ text: `   >> VARIAZIONE: ${it.variationName}`, section: 'items' });
            }
            const previewText = document.lines.map((line) => line.text).join('\n');
            const printerConfig = {
                name: deptInfo.printer_name,
                manufacturer: deptInfo.manufacturer, model: deptInfo.model,
                printer_ip: deptInfo.printer_ip, printer_port: deptInfo.printer_port,
                codepage_byte: deptInfo.codepage_byte, enable_buzzer: deptInfo.enable_buzzer,
                profile: {
                    fonts: deptInfo.fonts, uppercase_sections: deptInfo.uppercase_sections,
                    header_text: deptInfo.header_text, footer_text: deptInfo.footer_text,
                    header_size: deptInfo.header_size, order_info_size: deptInfo.order_info_size,
                    items_size: deptInfo.items_size, footer_size: deptInfo.footer_size,
                    receipt_header_text: deptInfo.receipt_header_text, receipt_footer_text: deptInfo.receipt_footer_text,
                    receipt_header_size: deptInfo.receipt_header_size, receipt_order_info_size: deptInfo.receipt_order_info_size,
                    receipt_items_size: deptInfo.receipt_items_size, receipt_footer_size: deptInfo.receipt_footer_size,
                },
            };
            const rawBuffer = (0, printerService_1.buildPrinterBuffer)(printerConfig, document);
            const jobRes = await client.query(`INSERT INTO print_jobs (order_id, department_id, printer_id, job_type, raw_payload, preview_text, document_json)
         VALUES ($1, $2, $3, 'ORDER_TICKET', $4, $5, $6) RETURNING id`, [orderId, deptId, Number(deptInfo.printer_id), rawBuffer, previewText, JSON.stringify(document)]);
            jobsToPrint.push({
                jobId: jobRes.rows[0].id,
                printerId: Number(deptInfo.printer_id),
                config: printerConfig,
                buffer: rawBuffer,
            });
        }
        if (orderMode.receipt_printer_id) {
            const receiptPrinterResult = await client.query(`SELECT p.name AS printer_name,p.manufacturer,p.model,p.printer_ip,p.printer_port,p.codepage_byte,p.enable_buzzer,
          pp.header_text,pp.footer_text,pp.header_size,pp.order_info_size,pp.items_size,pp.footer_size,
          pp.receipt_header_text,pp.receipt_footer_text,pp.receipt_header_size,pp.receipt_order_info_size,pp.receipt_items_size,pp.receipt_footer_size,pp.receipt_price_alignment,pp.fonts,pp.visible_fields,pp.uppercase_sections
        FROM printers p JOIN print_profiles pp ON pp.id=p.profile_id AND pp.event_id=p.event_id
        WHERE p.id=$1 AND p.event_id=$2 AND p.is_active=TRUE`, [orderMode.receipt_printer_id, eventId]);
            if (!receiptPrinterResult.rowCount)
                throw new Error('La stampante del riepilogo cliente non è disponibile.');
            const receiptPrinter = receiptPrinterResult.rows[0];
            const receiptVisible = receiptPrinter.visible_fields?.receipt ?? {};
            const receiptDocument = { kind: 'CUSTOMER_RECEIPT', lines: [
                    { text: 'RIEPILOGO ORDINE', align: 'center', bold: true, size: 'double', section: 'orderInfo' },
                    ...(receiptVisible.service !== false ? [{ text: `SERVIZIO: ${orderMode.name}`, section: 'orderInfo' }] : []),
                    { text: [receiptVisible.orderNumber !== false ? `Ordine #${dailyNumber}` : '', receiptVisible.time !== false ? timeStr : ''].filter(Boolean).join(' | '), section: 'orderInfo' },
                ] };
            const tableAndCovers = [];
            if (tableNumber && receiptVisible.table !== false)
                tableAndCovers.push(`TAVOLO: ${tableNumber}`);
            if (orderMode.requires_covers && receiptVisible.covers !== false)
                tableAndCovers.push(`COPERTI: ${covers}`);
            if (tableAndCovers.length)
                receiptDocument.lines.push({ text: tableAndCovers.join('   |   '), section: 'orderInfo' });
            if (customerName && receiptVisible.customer !== false)
                receiptDocument.lines.push({ text: `CLIENTE: ${customerName}`, section: 'orderInfo' });
            if (pickupCode && receiptVisible.pager !== false)
                receiptDocument.lines.push({ text: `CERCAPERSONE: ${pickupCode}`, section: 'orderInfo' });
            receiptDocument.lines.push(...(receiptVisible.operator !== false ? [{ text: `OPERATORE: ${operatorName}`, section: 'orderInfo' }] : []), { text: '------------------------------------------' }, { text: 'ARTICOLI', bold: true, section: 'items' });
            for (const item of processedItems) {
                const unitPrice = Number(item.price) + item.variationPrice;
                const rowTotal = unitPrice * Number(item.quantity);
                receiptDocument.lines.push({ text: `${item.quantity}x ${item.name}`, bold: true, section: 'items' });
                if (item.variationName)
                    receiptDocument.lines.push({ text: `   Variazione: ${item.variationName}`, section: 'items' });
                receiptDocument.lines.push({ text: `${unitPrice.toFixed(2).replace('.', ',')} x ${item.quantity} = ${rowTotal.toFixed(2).replace('.', ',')} EUR`, align: receiptPrinter.receipt_price_alignment === 'left' ? 'left' : 'right', section: 'items' });
            }
            receiptDocument.lines.push({ text: '------------------------------------------' });
            if (discountAmount > 0) {
                const discountLabels = { FREE_DRINKS: 'Omaggio bere', FREE_ALL: 'Omaggio totale', PERCENTAGE: `Sconto ${perc}%` };
                receiptDocument.lines.push({ text: `${discountLabels[input.discountType] ?? 'Sconto'}: -${discountAmount.toFixed(2)} EUR`, section: 'orderInfo' });
                if (input.discountReason?.trim())
                    receiptDocument.lines.push({ text: `Motivo: ${input.discountReason.trim()}`, section: 'orderInfo' });
            }
            receiptDocument.lines.push({ text: `TOTALE PAGATO: ${netTotal.toFixed(2)} EUR`, bold: true, size: 'double', section: 'orderInfo' });
            const receiptPreview = receiptDocument.lines.map((line) => line.text).join('\n');
            const receiptConfig = {
                name: receiptPrinter.printer_name,
                manufacturer: receiptPrinter.manufacturer, model: receiptPrinter.model,
                printer_ip: receiptPrinter.printer_ip, printer_port: receiptPrinter.printer_port,
                codepage_byte: receiptPrinter.codepage_byte, enable_buzzer: receiptPrinter.enable_buzzer,
                profile: {
                    fonts: receiptPrinter.fonts, uppercase_sections: receiptPrinter.uppercase_sections,
                    header_text: receiptPrinter.header_text, footer_text: receiptPrinter.footer_text,
                    header_size: receiptPrinter.header_size, order_info_size: receiptPrinter.order_info_size,
                    items_size: receiptPrinter.items_size, footer_size: receiptPrinter.footer_size,
                    receipt_header_text: receiptPrinter.receipt_header_text, receipt_footer_text: receiptPrinter.receipt_footer_text,
                    receipt_header_size: receiptPrinter.receipt_header_size, receipt_order_info_size: receiptPrinter.receipt_order_info_size,
                    receipt_items_size: receiptPrinter.receipt_items_size, receipt_footer_size: receiptPrinter.receipt_footer_size,
                },
            };
            const receiptBuffer = (0, printerService_1.buildPrinterBuffer)(receiptConfig, receiptDocument);
            const receiptJob = await client.query(`INSERT INTO print_jobs (order_id,printer_id,job_type,raw_payload,preview_text,document_json)
        VALUES ($1,$2,'CUSTOMER_RECEIPT',$3,$4,$5) RETURNING id`, [orderId, Number(orderMode.receipt_printer_id), receiptBuffer, receiptPreview, JSON.stringify(receiptDocument)]);
            jobsToPrint.push({ jobId: receiptJob.rows[0].id, printerId: Number(orderMode.receipt_printer_id), config: receiptConfig, buffer: receiptBuffer });
        }
        await client.query('DELETE FROM order_drafts WHERE user_id=$1 AND draft_id=$2', [input.userId, input.draftId]);
        await client.query('COMMIT');
        // 9. Aggiornamento Real-Time via Socket.io
        if (updatedStocks.length > 0)
            io.emit('stock:updated', updatedStocks);
        io.emit('order:created', { orderId, dailyNumber, tableNumber });
        io.emit('kitchen:updated', { eventId });
        // 10. Invio asincrono tramite il driver associato a marca e modello
        const printerQueues = new Map();
        for (const job of jobsToPrint) {
            const previousJob = printerQueues.get(job.printerId) ?? Promise.resolve();
            const queuedJob = previousJob.catch(() => undefined).then(async () => {
                try {
                    await (0, printerService_1.sendPrinterBuffer)(job.config, job.buffer);
                    await db_1.pool.query("UPDATE print_jobs SET status = 'PRINTED', printed_at = NOW() WHERE id = $1", [job.jobId]);
                }
                catch (err) {
                    try {
                        await db_1.pool.query("UPDATE print_jobs SET status = 'FAILED', error_message = $1 WHERE id = $2", [err.message, job.jobId]);
                    }
                    catch { /* l'errore di stampa resta segnalato anche se il log non è raggiungibile */ }
                    io.emit('print:failed', { orderId, dailyNumber, error: err.message });
                }
            });
            printerQueues.set(job.printerId, queuedJob);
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
