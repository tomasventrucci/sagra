"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SewooLkT32EbDriver = exports.SewooSlkTs100Driver = exports.GenericEscPosDriver = exports.GENERIC_ESC_POS_DIALECT = void 0;
exports.resolvePrinterDriver = resolvePrinterDriver;
exports.buildPrinterBuffer = buildPrinterBuffer;
exports.printDocument = printDocument;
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
    align: { left: `${ESC}a\x00`, center: `${ESC}a\x01` },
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
        const headerLines = profile?.header_text
            ? [...profile.header_text.split(/\r?\n/).map((text) => ({ text, section: 'header' })), { text: '', section: 'header' }]
            : [];
        const footerLines = profile?.footer_text
            ? [{ text: '', section: 'footer' }, ...profile.footer_text.split(/\r?\n/).map((text) => ({ text, section: 'footer' }))]
            : [];
        for (const line of [...headerLines, ...document.lines, ...footerLines]) {
            payload += this.dialect.align[line.align ?? 'left'];
            const profileSize = line.section === 'header' ? profile?.header_size
                : line.section === 'orderInfo' ? profile?.order_info_size
                    : line.section === 'items' ? profile?.items_size
                        : line.section === 'footer' ? profile?.footer_size
                            : undefined;
            payload += this.dialect.size[profileSize ?? line.size ?? 'normal'];
            payload += line.bold ? this.dialect.bold.on : this.dialect.bold.off;
            payload += `${line.text}\n`;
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
    if (!driver)
        throw new Error(`Driver non configurato per ${config.manufacturer} ${config.model}.`);
    return driver;
}
function buildPrinterBuffer(config, document) {
    return resolvePrinterDriver(config).build(document, config);
}
function printDocument(config, document) {
    return sendPrinterBuffer(config, buildPrinterBuffer(config, document));
}
/** Sends an already-rendered job; model resolution still guards unsupported devices. */
function sendPrinterBuffer(config, buffer) {
    resolvePrinterDriver(config);
    return new Promise((resolve, reject) => {
        const client = new net_1.default.Socket();
        client.setTimeout(3500);
        client.connect(config.printer_port, config.printer_ip, () => {
            client.write(buffer, (error) => {
                if (error) {
                    client.destroy();
                    reject(error);
                    return;
                }
                client.end();
                resolve();
            });
        });
        client.on('error', (err) => {
            client.destroy();
            reject(new Error(`Errore stampante ${config.manufacturer} ${config.model} (${config.printer_ip}:${config.printer_port}): ${err.message}`));
        });
        client.on('timeout', () => {
            client.destroy();
            reject(new Error(`Timeout stampante ${config.manufacturer} ${config.model} (${config.printer_ip}:${config.printer_port})`));
        });
    });
}
function plainTextDocument(text) {
    return { lines: text.split('\n').map((line) => ({ text: line })) };
}
