"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrinterHealthMonitor = void 0;
const printerService_1 = require("./printerService");
function interpretStatus(status) {
    const { printer, offlineCause, error, paper } = status;
    const coverOpen = (offlineCause & 0x04) !== 0;
    const paperOut = !coverOpen && (((paper & 0x60) === 0x60) || (offlineCause & 0x20) !== 0);
    const paperLow = !coverOpen && !paperOut && (paper & 0x0c) === 0x0c;
    const problems = [];
    if (coverOpen)
        problems.push('Coperchio aperto');
    if (paperOut)
        problems.push('Carta terminata');
    if ((error & 0x08) !== 0)
        problems.push('Errore taglierina');
    if ((error & 0x04) !== 0)
        problems.push('Errore stampante recuperabile');
    if ((error & 0x20) !== 0)
        problems.push('Errore stampante non recuperabile');
    if ((error & 0x40) !== 0)
        problems.push('Errore stampante con recupero automatico');
    const isOffline = (printer & 0x08) !== 0;
    if (isOffline && problems.length === 0)
        problems.push('Stampante offline');
    if (problems.length > 0)
        return { state: 'ERROR', message: problems.join('; ') };
    if (paperLow)
        return { state: 'WARNING', message: 'Carta in esaurimento' };
    return { state: 'ONLINE', message: 'Stampante raggiungibile e pronta' };
}
class PrinterHealthMonitor {
    pool;
    broadcast;
    intervalMs;
    snapshots = new Map();
    timer = null;
    currentCheck = null;
    constructor(pool, broadcast, intervalMs = 30_000) {
        this.pool = pool;
        this.broadcast = broadcast;
        this.intervalMs = intervalMs;
    }
    start() {
        if (this.timer)
            return;
        void this.checkNow().catch((error) => console.error('Controllo stampanti iniziale non riuscito:', error));
        this.timer = setInterval(() => {
            void this.checkNow().catch((error) => console.error('Controllo periodico stampanti non riuscito:', error));
        }, this.intervalMs);
        this.timer.unref();
    }
    getCurrent() {
        return [...this.snapshots.values()].sort((a, b) => a.name.localeCompare(b.name, 'it'));
    }
    checkNow() {
        if (this.currentCheck)
            return this.currentCheck;
        const check = this.performCheck();
        this.currentCheck = check;
        const clearCurrent = () => { if (this.currentCheck === check)
            this.currentCheck = null; };
        void check.then(clearCurrent, clearCurrent);
        return check;
    }
    async checkPrinterNow(printerId) {
        const result = await this.pool.query(`SELECT p.id AS printer_id,p.event_id,p.name,p.printer_ip,p.printer_port
      FROM printers p JOIN events e ON e.id=p.event_id
      WHERE p.id=$1 AND p.is_active=TRUE AND e.is_active=TRUE`, [printerId]);
        const printer = result.rows[0];
        if (!printer) {
            this.snapshots.delete(printerId);
            return null;
        }
        return this.checkPrinter(printer, true);
    }
    async performCheck() {
        const result = await this.pool.query(`SELECT p.id AS printer_id,p.event_id,p.name,p.printer_ip,p.printer_port
      FROM printers p JOIN events e ON e.id=p.event_id
      WHERE p.is_active=TRUE AND e.is_active=TRUE
      ORDER BY p.name,p.id`);
        const currentIds = new Set();
        for (const printer of result.rows) {
            const id = Number(printer.printer_id);
            currentIds.add(id);
            await this.checkPrinter(printer);
        }
        for (const id of this.snapshots.keys()) {
            if (!currentIds.has(id))
                this.snapshots.delete(id);
        }
        return this.getCurrent();
    }
    async checkPrinter(printer, forceBroadcast = false) {
        const id = Number(printer.printer_id);
        let next;
        try {
            const rawStatus = await (0, printerService_1.queryPrinterRealtimeStatus)({ printer_ip: printer.printer_ip, printer_port: Number(printer.printer_port) });
            next = {
                printerId: id,
                eventId: Number(printer.event_id),
                name: printer.name,
                ip: printer.printer_ip,
                port: Number(printer.printer_port),
                ...interpretStatus(rawStatus),
                checkedAt: new Date().toISOString(),
            };
        }
        catch {
            next = {
                printerId: id,
                eventId: Number(printer.event_id),
                name: printer.name,
                ip: printer.printer_ip,
                port: Number(printer.printer_port),
                state: 'UNREACHABLE',
                message: 'Stampante non raggiungibile sulla rete',
                checkedAt: new Date().toISOString(),
            };
        }
        const previous = this.snapshots.get(id);
        this.snapshots.set(id, next);
        if (forceBroadcast || !previous || previous.name !== next.name || previous.ip !== next.ip || previous.state !== next.state || previous.message !== next.message) {
            this.broadcast(next);
        }
        return next;
    }
}
exports.PrinterHealthMonitor = PrinterHealthMonitor;
