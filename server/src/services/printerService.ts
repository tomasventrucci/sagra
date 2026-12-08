import net from 'net';
import iconv from 'iconv-lite';

export type TicketAlignment = 'left' | 'center' | 'right';
export type TicketSize = 'normal' | 'double' | 'doubleHeight';
export type TicketSection = 'header' | 'orderInfo' | 'items' | 'footer';

export type TicketFonts = { internal: Record<TicketSection, 'A' | 'B'>; receipt: Record<TicketSection, 'A' | 'B'> };

export interface PrintProfileSettings {
  fonts?: TicketFonts;
  uppercase_sections?: { internal: Record<TicketSection, boolean>; receipt: Record<TicketSection, boolean> };
  header_text: string;
  footer_text: string;
  header_size: TicketSize;
  order_info_size: TicketSize;
  items_size: TicketSize;
  footer_size: TicketSize;
  receipt_header_text?: string;
  receipt_footer_text?: string;
  receipt_header_size?: TicketSize;
  receipt_order_info_size?: TicketSize;
  receipt_items_size?: TicketSize;
  receipt_footer_size?: TicketSize;
}

export interface TicketLine {
  text: string;
  align?: TicketAlignment;
  bold?: boolean;
  size?: TicketSize;
  section?: TicketSection;
}

export interface PrintDocument {
  lines: TicketLine[];
  kind?: 'INTERNAL' | 'CUSTOMER_RECEIPT';
  cut?: boolean;
}

export interface PrinterConfig {
  name?: string;
  manufacturer: string;
  model: string;
  printer_ip: string;
  printer_port: number;
  codepage_byte: number;
  enable_buzzer: boolean;
  profile?: PrintProfileSettings;
}

export interface PrinterRealtimeStatus {
  printer: number;
  offlineCause: number;
  error: number;
  paper: number;
}

export interface EscPosDialect {
  encoding: string;
  init: string;
  setCodepage: (byte: number) => string;
  align: Record<TicketAlignment, string>;
  bold: Record<'on' | 'off', string>;
  size: Record<TicketSize, string>;
  buzzer: string;
  feedAndCut: string;
}

const ESC = '\x1B';
const GS = '\x1D';

/** Base ESC/POS dialect. Concrete drivers can override individual commands/capabilities. */
export const GENERIC_ESC_POS_DIALECT: EscPosDialect = {
  encoding: 'cp858',
  init: `${ESC}@`,
  setCodepage: (byte) => `${ESC}t${String.fromCharCode(byte)}`,
  align: { left: `${ESC}a\x00`, center: `${ESC}a\x01`, right: `${ESC}a\x02` },
  bold: { on: `${ESC}E\x01`, off: `${ESC}E\x00` },
  size: { normal: `${GS}!\x00`, double: `${GS}!\x11`, doubleHeight: `${GS}!\x01` },
  buzzer: `${ESC}B\x03\x02`,
  feedAndCut: `\n\n\n\n${GS}V\x42\x00`,
};

export interface PrinterDriver {
  readonly id: string;
  build(document: PrintDocument, config: PrinterConfig): Buffer;
}

export class GenericEscPosDriver implements PrinterDriver {
  readonly id: string;
  constructor(private readonly dialect: EscPosDialect = GENERIC_ESC_POS_DIALECT, id = 'GENERIC/ESC_POS') {
    this.id = id;
  }

  build(document: PrintDocument, config: PrinterConfig): Buffer {
    let payload = this.dialect.init + this.dialect.setCodepage(config.codepage_byte);
    if (config.enable_buzzer) payload += this.dialect.buzzer;
    const profile = config.profile;
    const isReceipt = document.kind === 'CUSTOMER_RECEIPT';
    const headerText = isReceipt ? profile?.receipt_header_text : profile?.header_text;
    const footerText = isReceipt ? profile?.receipt_footer_text : profile?.footer_text;
    const headerLines: TicketLine[] = headerText
      ? [...headerText.split(/\r?\n/).map((text) => ({ text, section: 'header' as const })), { text: '', section: 'header' as const }]
      : [];
    const footerLines: TicketLine[] = footerText
      ? [{ text: '', section: 'footer' as const }, ...footerText.split(/\r?\n/).map((text) => ({ text, section: 'footer' as const }))]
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
    if (document.cut !== false) payload += this.dialect.feedAndCut;
    return iconv.encode(payload, this.dialect.encoding);
  }
}

// Current Sewoo profiles use the shared ESC/POS command set. Keep model registration
// separate so a verified firmware/model difference can be specialized in one driver.
export class SewooSlkTs100Driver extends GenericEscPosDriver {
  constructor() { super(GENERIC_ESC_POS_DIALECT, 'SEWOO/SLK-TS100'); }
}

export class SewooLkT32EbDriver extends GenericEscPosDriver {
  constructor() { super(GENERIC_ESC_POS_DIALECT, 'SEWOO/LK-T32EB'); }
}

const drivers = new Map<string, PrinterDriver>([
  ['GENERIC/ESC_POS', new GenericEscPosDriver()],
  ['SEWOO/SLK-TS100', new SewooSlkTs100Driver()],
  ['SEWOO/LK-T32EB', new SewooLkT32EbDriver()],
]);

export function resolvePrinterDriver(config: Pick<PrinterConfig, 'manufacturer' | 'model' | 'name' | 'printer_ip'>): PrinterDriver {
  const key = `${config.manufacturer.trim().toUpperCase()}/${config.model.trim().toUpperCase()}`;
  const driver = drivers.get(key);
  if (!driver) {
    const printerLabel = config.name?.trim() || `${config.manufacturer} ${config.model}`;
    const ip = config.printer_ip ? ` (IP ${config.printer_ip})` : '';
    throw new Error(`Driver non configurato per la stampante "${printerLabel}"${ip}.`);
  }
  return driver;
}

export function buildPrinterBuffer(config: PrinterConfig, document: PrintDocument): Buffer {
  return resolvePrinterDriver(config).build(document, config);
}

export function printDocument(config: PrinterConfig, document: PrintDocument): Promise<void> {
  return sendPrinterBuffer(config, buildPrinterBuffer(config, document));
}

const printerOperationQueues = new Map<string, Promise<void>>();

async function withPrinterQueue<T>(config: Pick<PrinterConfig, 'printer_ip' | 'printer_port'>, operation: () => Promise<T>): Promise<T> {
  const key = `${config.printer_ip}:${config.printer_port}`;
  const previous = printerOperationQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => { release = resolve; });
  const tail = previous.then(() => current);
  printerOperationQueues.set(key, tail);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (printerOperationQueues.get(key) === tail) printerOperationQueues.delete(key);
  }
}

/** Queries ESC/POS real-time status (DLE EOT 1–4) without printing. */
export function queryPrinterRealtimeStatus(config: Pick<PrinterConfig, 'printer_ip' | 'printer_port'>): Promise<PrinterRealtimeStatus> {
  return withPrinterQueue(config, () => new Promise((resolve, reject) => {
    const client = new net.Socket();
    const received: number[] = [];
    let wakeReader: (() => void) | null = null;
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      client.destroy();
      reject(error);
    };
    const readByte = (): Promise<number> => new Promise((resolveByte, rejectByte) => {
      const deadline = setTimeout(() => rejectByte(new Error('Timeout risposta stato ESC/POS.')), 1200);
      const checkBuffer = () => {
        if (received.length > 0) {
          clearTimeout(deadline);
          resolveByte(received.shift()!);
        } else {
          wakeReader = checkBuffer;
        }
      };
      checkBuffer();
    });

    client.setTimeout(1800);
    client.on('data', (chunk: Buffer) => {
      received.push(...chunk);
      wakeReader?.();
      wakeReader = null;
    });
    client.once('error', (error) => fail(new Error(`Errore connessione ESC/POS (${config.printer_ip}:${config.printer_port}): ${error.message}`)));
    client.once('timeout', () => fail(new Error(`Timeout connessione ESC/POS (${config.printer_ip}:${config.printer_port}).`)));
    client.connect(config.printer_port, config.printer_ip, async () => {
      try {
        const status: number[] = [];
        for (let query = 1; query <= 4; query += 1) {
          const command = Buffer.from([0x10, 0x04, query]);
          await new Promise<void>((resolveWrite, rejectWrite) => client.write(command, (error) => error ? rejectWrite(error) : resolveWrite()));
          status.push(await readByte());
        }
        client.end(() => {
          if (settled) return;
          settled = true;
          resolve({ printer: status[0], offlineCause: status[1], error: status[2], paper: status[3] });
        });
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }));
}

/** Sends an already-rendered job; model resolution still guards unsupported devices. */
export function sendPrinterBuffer(config: PrinterConfig, buffer: Buffer): Promise<void> {
  resolvePrinterDriver(config);
  const printerLabel = config.name?.trim() || `${config.manufacturer} ${config.model}`;
  return withPrinterQueue(config, () => new Promise((resolve, reject) => {
    const client = new net.Socket();
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      client.destroy();
      reject(error);
    };
    client.setTimeout(3500);
    client.connect(config.printer_port, config.printer_ip, () => {
      client.write(buffer, (error) => {
        if (error) { fail(error); return; }
        client.end(() => {
          if (settled) return;
          settled = true;
          resolve();
        });
      });
    });
    client.once('error', (err) => fail(new Error(`Errore stampante "${printerLabel}" (IP ${config.printer_ip}:${config.printer_port}): ${err.message}`)));
    client.once('timeout', () => fail(new Error(`Timeout stampante "${printerLabel}" (IP ${config.printer_ip}:${config.printer_port})`)));
  }));
}

export function plainTextDocument(text: string): PrintDocument {
  return { lines: text.split('\n').map((line) => ({ text: line })) };
}
