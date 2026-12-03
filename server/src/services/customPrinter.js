"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CUSTOM_CMD = void 0;
exports.buildCustomTicketBuffer = buildCustomTicketBuffer;
exports.sendToCustomPrinter = sendToCustomPrinter;
const net_1 = __importDefault(require("net"));
const iconv_lite_1 = __importDefault(require("iconv-lite"));
const ESC = '\x1B';
const GS = '\x1D';
exports.CUSTOM_CMD = {
    INIT: `${ESC}@`,
    ALIGN_CENTER: `${ESC}a\x01`,
    ALIGN_LEFT: `${ESC}a\x00`,
    BOLD_ON: `${ESC}E\x01`,
    BOLD_OFF: `${ESC}E\x00`,
    DOUBLE_SIZE: `${GS}!\x11`, // Doppia altezza e doppia larghezza
    DOUBLE_HEIGHT: `${GS}!\x01`, // Solo doppia altezza
    NORMAL_SIZE: `${GS}!\x00`,
    BEEP: `${ESC}B\x03\x02`, // 3 bip brevi (cicalino Custom)
    FEED_AND_CUT: `\n\n\n\n${GS}V\x42\x00` // 4 righe vuote + taglio parziale Custom
};
function buildCustomTicketBuffer(textLines, codepageByte = 19, enableBuzzer = true) {
    const setCodepage = `${ESC}t${String.fromCharCode(codepageByte)}`;
    const header = exports.CUSTOM_CMD.INIT + setCodepage + (enableBuzzer ? exports.CUSTOM_CMD.BEEP : '');
    const fullPayload = header + textLines + exports.CUSTOM_CMD.FEED_AND_CUT;
    return iconv_lite_1.default.encode(fullPayload, 'cp858');
}
function sendToCustomPrinter(ip, port, buffer) {
    return new Promise((resolve, reject) => {
        const client = new net_1.default.Socket();
        client.setTimeout(3500);
        client.connect(port, ip, () => {
            client.write(buffer, () => {
                client.end();
                resolve();
            });
        });
        client.on('error', (err) => {
            client.destroy();
            reject(new Error(`Errore stampante Custom (${ip}:${port}): ${err.message}`));
        });
        client.on('timeout', () => {
            client.destroy();
            reject(new Error(`Timeout stampante Custom (${ip}:${port})`));
        });
    });
}
//# sourceMappingURL=customPrinter.js.map