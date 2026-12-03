import net from 'net';
import iconv from 'iconv-lite';

const ESC = '\x1B';
const GS = '\x1D';

export const CUSTOM_CMD = {
  INIT: `${ESC}@`,
  ALIGN_CENTER: `${ESC}a\x01`,
  ALIGN_LEFT: `${ESC}a\x00`,
  BOLD_ON: `${ESC}E\x01`,
  BOLD_OFF: `${ESC}E\x00`,
  DOUBLE_SIZE: `${GS}!\x11`,       // Doppia altezza e doppia larghezza
  DOUBLE_HEIGHT: `${GS}!\x01`,     // Solo doppia altezza
  NORMAL_SIZE: `${GS}!\x00`,
  BEEP: `${ESC}B\x03\x02`,         // 3 bip brevi (cicalino Custom)
  FEED_AND_CUT: `\n\n\n\n${GS}V\x42\x00` // 4 righe vuote + taglio parziale Custom
};

export function buildCustomTicketBuffer(
  textLines: string,
  codepageByte: number = 19,
  enableBuzzer: boolean = true
): Buffer {
  const setCodepage = `${ESC}t${String.fromCharCode(codepageByte)}`;
  const header = CUSTOM_CMD.INIT + setCodepage + (enableBuzzer ? CUSTOM_CMD.BEEP : '');
  const fullPayload = header + textLines + CUSTOM_CMD.FEED_AND_CUT;
  
  return iconv.encode(fullPayload, 'cp858');
}

export function sendToCustomPrinter(ip: string, port: number, buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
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
