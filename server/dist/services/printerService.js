"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SewooLkT32EbDriver = exports.SewooSlkTs100Driver = exports.GenericEscPosDriver = exports.GENERIC_ESC_POS_DIALECT = void 0;
exports.resolvePrinterDriver = resolvePrinterDriver;
exports.buildPrinterBuffer = buildPrinterBuffer;
exports.printDocument = printDocument;
exports.queryPrinterRealtimeStatus = queryPrinterRealtimeStatus;
exports.sendPrinterBuffer = sendPrinterBuffer;
exports.plainTextDocument = plainTextDocument;
const net_1 = __importDefault(require("net"));
const iconv_lite_1 = __importDefault(require("iconv-lite"));
const ESC = '\x1B';
const GS = '\x1D';
/** Base ESC/POS dialect. Concrete drivers can override individual commands/capabilities. */
exports.GENERIC_ESC_POS_DIALECT = {
    encoding: 'cp858',
    init: `${ESC}@`,
    setCodepage: (byte) => `${ESC}t${String.fromCharCode(byte)}`,
    align: { left: `${ESC}a\x00`, center: `${ESC}a\x01`, right: `${ESC}a\x02` },
    bold: { on: `${ESC}E\x01`, off: `${ESC}E\x00` },
    size: { normal: `${GS}!\x00`, double: `${GS}!\x11`, doubleHeight: `${GS}!\x01` },
    buzzer: `${ESC}B\x03\x02`,
    feedAndCut: `\n\n\n\n${GS}V\x42\x00`,
};
class GenericEscPosDriver {
    dialect;
    id;
    constructor(dialect = exports.GENERIC_ESC_POS_DIALECT, id = 'GENERIC/ESC_POS') {
        this.dialect = dialect;
        this.id = id;
    }
    build(document, config) {
        let payload = this.dialect.init + this.dialect.setCodepage(config.codepage_byte);
        if (config.enable_buzzer)
            payload += this.dialect.buzzer;
        const profile = config.profile;
        const isReceipt = document.kind === 'CUSTOMER_RECEIPT';
        const headerText = isReceipt ? profile?.receipt_header_text : profile?.header_text;
        const footerText = isReceipt ? profile?.receipt_footer_text : profile?.footer_text;
        const headerLines = headerText
            ? [...headerText.split(/\r?\n/).map((text) => ({ text, section: 'header' })), { text: '', section: 'header' }]
            : [];
        const footerLines = footerText
            ? [{ text: '', section: 'footer' }, ...footerText.split(/\r?\n/).map((text) => ({ text, section: 'footer' }))]
            : [];
        for (const line of [...headerLines, ...document.lines, ...footerLines]) {
            const font = line.section ? (isReceipt ? profile?.fonts?.receipt : profile?.fonts?.internal)?.[line.section] : 'A';
            payload += `${ESC}M${font === 'B' ? '\x01' : '\x00'}`;
            payload += this.dialect.align[line.align ?? 'left'];
            const profileSize = line.section === 'header' ? (isReceipt ? profile?.receipt_header_size : profile?.header_size)
                : line.section === 'orderInfo' ? (isReceipt ? profile?.receipt_order_info_size : profile?.order_info_size)
                    : line.section === 'items' ? (isReceipt ? profile?.receipt_items_size : profile?.items_size)
                        : line.section === 'footer' ? (isReceipt ? profile?.receipt_footer_size : profile?.footer_size)
                            : undefined;
            payload += this.dialect.size[profileSize ?? line.size ?? 'normal'];
            payload += line.bold ? this.dialect.bold.on : this.dialect.bold.off;
            const uppercase = line.section && (isReceipt ? profile?.uppercase_sections?.receipt : profile?.uppercase_sections?.internal)?.[line.section];
            payload += `${uppercase ? line.text.toLocaleUpperCase('it-IT') : line.text}\n`;
            payload += this.dialect.bold.off + this.dialect.size.normal;
        }
        if (document.cut !== false)
            payload += this.dialect.feedAndCut;
        return iconv_lite_1.default.encode(payload, this.dialect.encoding);
    }
}
exports.GenericEscPosDriver = GenericEscPosDriver;
// Current Sewoo profiles use the shared ESC/POS command set. Keep model registration
// separate so a verified firmware/model difference can be specialized in one driver.
class SewooSlkTs100Driver extends GenericEscPosDriver {
    constructor() { super(exports.GENERIC_ESC_POS_DIALECT, 'SEWOO/SLK-TS100'); }
}
exports.SewooSlkTs100Driver = SewooSlkTs100Driver;
class SewooLkT32EbDriver extends GenericEscPosDriver {
    constructor() { super(exports.GENERIC_ESC_POS_DIALECT, 'SEWOO/LK-T32EB'); }
}
exports.SewooLkT32EbDriver = SewooLkT32EbDriver;
const drivers = new Map([
    ['GENERIC/ESC_POS', new GenericEscPosDriver()],
    ['SEWOO/SLK-TS100', new SewooSlkTs100Driver()],
    ['SEWOO/LK-T32EB', new SewooLkT32EbDriver()],
]);
function resolvePrinterDriver(config) {
    const key = `${config.manufacturer.trim().toUpperCase()}/${config.model.trim().toUpperCase()}`;
    const driver = drivers.get(key);
    if (!driver) {
        const printerLabel = config.name?.trim() || `${config.manufacturer} ${config.model}`;
        const ip = config.printer_ip ? ` (IP ${config.printer_ip})` : '';
        throw new Error(`Driver non configurato per la stampante "${printerLabel}"${ip}.`);
    }
    return driver;
}
function buildPrinterBuffer(config, document) {
    return resolvePrinterDriver(config).build(document, config);
}
function printDocument(config, document) {
    return sendPrinterBuffer(config, buildPrinterBuffer(config, document));
}
const printerOperationQueues = new Map();
async function withPrinterQueue(config, operation) {
    const key = `${config.printer_ip}:${config.printer_port}`;
    const previous = printerOperationQueues.get(key) ?? Promise.resolve();
    let release;
    const current = new Promise((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    printerOperationQueues.set(key, tail);
    await previous;
    try {
        return await operation();
    }
    finally {
        release();
        if (printerOperationQueues.get(key) === tail)
            printerOperationQueues.delete(key);
    }
}
/** Queries ESC/POS real-time status (DLE EOT 1–4) without printing. */
function queryPrinterRealtimeStatus(config) {
    return withPrinterQueue(config, () => new Promise((resolve, reject) => {
        const client = new net_1.default.Socket();
        const received = [];
        let wakeReader = null;
        let settled = false;
        const fail = (error) => {
            if (settled)
                return;
            settled = true;
            client.destroy();
            reject(error);
        };
        const readByte = () => new Promise((resolveByte, rejectByte) => {
            const deadline = setTimeout(() => rejectByte(new Error('Timeout risposta stato ESC/POS.')), 1200);
            const checkBuffer = () => {
                if (received.length > 0) {
                    clearTimeout(deadline);
                    resolveByte(received.shift());
                }
                else {
                    wakeReader = checkBuffer;
                }
            };
            checkBuffer();
        });
        client.setTimeout(1800);
        client.on('data', (chunk) => {
            received.push(...chunk);
            wakeReader?.();
            wakeReader = null;
        });
        client.once('error', (error) => fail(new Error(`Errore connessione ESC/POS (${config.printer_ip}:${config.printer_port}): ${error.message}`)));
        client.once('timeout', () => fail(new Error(`Timeout connessione ESC/POS (${config.printer_ip}:${config.printer_port}).`)));
        client.connect(config.printer_port, config.printer_ip, async () => {
            try {
                const status = [];
                for (let query = 1; query <= 4; query += 1) {
                    const command = Buffer.from([0x10, 0x04, query]);
                    await new Promise((resolveWrite, rejectWrite) => client.write(command, (error) => error ? rejectWrite(error) : resolveWrite()));
                    status.push(await readByte());
                }
                client.end(() => {
                    if (settled)
                        return;
                    settled = true;
                    resolve({ printer: status[0], offlineCause: status[1], error: status[2], paper: status[3] });
                });
            }
            catch (error) {
                fail(error instanceof Error ? error : new Error(String(error)));
            }
        });
    }));
}
/** Sends an already-rendered job; model resolution still guards unsupported devices. */
function sendPrinterBuffer(config, buffer) {
    resolvePrinterDriver(config);
    const printerLabel = config.name?.trim() || `${config.manufacturer} ${config.model}`;
    return withPrinterQueue(config, () => new Promise((resolve, reject) => {
        const client = new net_1.default.Socket();
        let settled = false;
        const fail = (error) => {
            if (settled)
                return;
            settled = true;
            client.destroy();
            reject(error);
        };
        client.setTimeout(3500);
        client.connect(config.printer_port, config.printer_ip, () => {
            client.write(buffer, (error) => {
                if (error) {
                    fail(error);
                    return;
                }
                client.end(() => {
                    if (settled)
                        return;
                    settled = true;
                    resolve();
                });
            });
        });
        client.once('error', (err) => fail(new Error(`Errore stampante "${printerLabel}" (IP ${config.printer_ip}:${config.printer_port}): ${err.message}`)));
        client.once('timeout', () => fail(new Error(`Timeout stampante "${printerLabel}" (IP ${config.printer_ip}:${config.printer_port})`)));
    }));
}
function plainTextDocument(text) {
    return { lines: text.split('\n').map((line) => ({ text: line })) };
}
