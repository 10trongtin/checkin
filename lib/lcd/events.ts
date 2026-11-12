import { EventEmitter } from "events";

export interface LcdWelcomeMessage {
  id: string;
  registrationId: string;
  eventId: string;
  fullName: string;
  agencyName: string;
  attendeeTypeName: string;
  attendeeTypeColorHex: string;
  avatarUrl: string | null; // NULL if no LCD_DISPLAY consent (§25.9)
  checkedInAt: string;
  checkedInPartySize: number;
  timestamp: number;
}

class LcdEventBus extends EventEmitter {
  private recentWelcomes: Map<string, LcdWelcomeMessage[]> = new Map();

  constructor() {
    super();
    this.setMaxListeners(100);
  }

  public publishWelcome(welcome: LcdWelcomeMessage) {
    const list = this.recentWelcomes.get(welcome.eventId) || [];
    // Keep last 10 welcomes
    list.unshift(welcome);
    if (list.length > 10) list.pop();
    this.recentWelcomes.set(welcome.eventId, list);

    this.emit(`welcome:${welcome.eventId}`, welcome);
  }

  public getRecentWelcomes(eventId: string): LcdWelcomeMessage[] {
    return this.recentWelcomes.get(eventId) || [];
  }

  public getActiveWelcome(eventId: string, durationSeconds: number = 10): LcdWelcomeMessage | null {
    const list = this.recentWelcomes.get(eventId);
    if (!list || list.length === 0) return null;
    const latest = list[0];
    const ageSeconds = (Date.now() - latest.timestamp) / 1000;
    if (ageSeconds <= durationSeconds) {
      return latest;
    }
    return null;
  }
}

// Global singleton to persist across HMR in dev
const globalForLcd = globalThis as unknown as { lcdBus: LcdEventBus };
export const lcdBus = globalForLcd.lcdBus || new LcdEventBus();
if (process.env.NODE_ENV !== "production") globalForLcd.lcdBus = lcdBus;
