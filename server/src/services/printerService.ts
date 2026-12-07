import net from 'net';
import iconv from 'iconv-lite';

export type TicketAlignment = 'left' | 'center';
export type TicketSize = 'normal' | 'double' | 'doubleHeight';
export type TicketSection = 'header' | 'orderInfo' | 'items' | 'footer';

export interface PrintProfileSettings {
  header_text: string;
  footer_text: string;
  header_size: TicketSize;
  order_info_size: TicketSize;
  items_size: TicketSize;
  footer_size: TicketSize;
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
  cut?: boolean;
}

export interface PrinterConfig {
  manufacturer: string;
  model: string;
  printer_ip: string;
  printer_port: number;
  codepage_byte: number;
  enable_buzzer: boolean;
  profile?: PrintProfileSettings;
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
  align: { left: `${ESC}a\x00`, center: `${ESC}a\x01` },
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
    const headerLines: TicketLine[] = profile?.header_text
      ? [...profile.header_text.split(/\r?\n/).map((text) => ({ text, section: 'header' as const })), { text: '', section: 'header' as const }]
      : [];
    const footerLines: TicketLine[] = profile?.footer_text
      ? [{ text: '', section: 'footer' as const }, ...profile.footer_text.split(/\r?\n/).map((text) => ({ text, section: 'footer' as const }))]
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

export function resolvePrinterDriver(config: Pick<PrinterConfig, 'manufacturer' | 'model'>): PrinterDriver {
  const key = `${config.manufacturer.trim().toUpperCase()}/${config.model.trim().toUpperCase()}`;
  const driver = drivers.get(key);
  if (!driver) throw new Error(`Driver non configurato per ${config.manufacturer} ${config.model}.`);
  return driver;
}

export function buildPrinterBuffer(config: PrinterConfig, document: PrintDocument): Buffer {
  return resolvePrinterDriver(config).build(document, config);
}

export function printDocument(config: PrinterConfig, document: PrintDocument): Promise<void> {
  return sendPrinterBuffer(config, buildPrinterBuffer(config, document));
}

/** Sends an already-rendered job; model resolution still guards unsupported devices. */
export function sendPrinterBuffer(config: PrinterConfig, buffer: Buffer): Promise<void> {
  resolvePrinterDriver(config);
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
    client.setTimeout(3500);
    client.connect(config.printer_port, config.printer_ip, () => {
      client.write(buffer, (error) => {
        if (error) { client.destroy(); reject(error); return; }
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

export function plainTextDocument(text: string): PrintDocument {
  return { lines: text.split('\n').map((line) => ({ text: line })) };
}
