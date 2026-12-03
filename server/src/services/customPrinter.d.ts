export declare const CUSTOM_CMD: {
    INIT: string;
    ALIGN_CENTER: string;
    ALIGN_LEFT: string;
    BOLD_ON: string;
    BOLD_OFF: string;
    DOUBLE_SIZE: string;
    DOUBLE_HEIGHT: string;
    NORMAL_SIZE: string;
    BEEP: string;
    FEED_AND_CUT: string;
};
export declare function buildCustomTicketBuffer(textLines: string, codepageByte?: number, enableBuzzer?: boolean): Buffer;
export declare function sendToCustomPrinter(ip: string, port: number, buffer: Buffer): Promise<void>;
//# sourceMappingURL=customPrinter.d.ts.map