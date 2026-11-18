import { EventEmitter } from "events";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

export interface LcdWelcomeMessage {
  id: string;
  registrationId: string;
  eventId: string;
  ticketCode?: string | null;
  fullName: string;
  agencyName: string;
  attendeeTypeName: string;
  attendeeTypeColorHex: string;
  avatarUrl: string | null; // NULL when attendee has not uploaded an avatar (§25.9, GÓI U5)
  avatarSignedUrl?: string | null; // Short-lived direct Storage URL when avatarUrl is present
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

  public clearWelcome(eventId: string, registrationId: string): void {
    const list = this.recentWelcomes.get(eventId);
    if (!list) return;
    this.recentWelcomes.set(
      eventId,
      list.filter((w) => w.registrationId !== registrationId)
    );
  }

  public clearWelcomeAvatar(eventId: string, registrationId: string): void {
    const list = this.recentWelcomes.get(eventId);
    if (!list) return;
    for (const item of list) {
      if (item.registrationId === registrationId) {
        item.avatarUrl = null;
        item.avatarSignedUrl = null;
      }
    }
  }
}

// Global singleton to persist across HMR in dev
const globalForLcd = globalThis as unknown as {
  lcdBus: LcdEventBus;
  lcdRealtimeClient: SupabaseClient | null;
};
export const lcdBus = globalForLcd.lcdBus || new LcdEventBus();
if (process.env.NODE_ENV !== "production") globalForLcd.lcdBus = lcdBus;

function getLcdRealtimeClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  if (!globalForLcd.lcdRealtimeClient) {
    globalForLcd.lcdRealtimeClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return globalForLcd.lcdRealtimeClient;
}

/**
 * Publishes an LCD welcome event locally (in-memory SSE bus) and via
 * Supabase Realtime HTTP broadcast so cross-instance serverless deployments
 * notify connected LCD TVs immediately (§10.2).
 */
export async function broadcastLcdWelcome(welcome: LcdWelcomeMessage): Promise<void> {
  lcdBus.publishWelcome(welcome);

  const client = getLcdRealtimeClient();
  if (!client) return;

  try {
    const channel = client.channel(`lcd:${welcome.eventId}`);
    await Promise.race([
      channel.httpSend("welcome", welcome),
      new Promise<void>((resolve) => setTimeout(resolve, 500)),
    ]);
  } catch {
    // Non-blocking: DB-backed SSE & polling fallback remain active
  }
}
