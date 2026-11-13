import { NextRequest, NextResponse } from "next/server";
import { validateLcdToken, getLcdState } from "@/lib/lcd/service";
import { lcdBus, LcdWelcomeMessage } from "@/lib/lcd/events";

export const dynamic = "force-dynamic";

/**
 * API #8: GET /api/lcd/[eventId]/stream (§9.3, §10.2)
 * Realtime SSE stream for LCD TV display.
 * Authorised with LCD token; does NOT use service role key in browser.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const { eventId } = await context.params;
  if (!eventId) {
    return NextResponse.json(
      { error: { code: "EVENT_ID_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token") || request.headers.get("x-lcd-token") || undefined;

  const { valid } = await validateLcdToken(eventId, token);
  if (!valid) {
    return NextResponse.json(
      { error: { code: "INVALID_LCD_TOKEN", message: "Sai token hiển thị màn hình LCD" } },
      { status: 403 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      // 1. Send initial state event and track last seen welcome for cross-instance DB sync
      let lastWelcomeKey: string | null = null;
      try {
        const initialState = await getLcdState(eventId, token);
        if (initialState) {
          if (initialState.activeWelcome) {
            lastWelcomeKey = `${initialState.activeWelcome.id}:${initialState.activeWelcome.checkedInAt}`;
          }
          const initPayload = `event: state\ndata: ${JSON.stringify(initialState)}\n\n`;
          controller.enqueue(encoder.encode(initPayload));
        }
      } catch (err) {
        console.error("Failed to send initial LCD state:", err);
      }

      // 2. Event listener for new check-ins on same Node instance
      const onWelcome = (welcome: LcdWelcomeMessage) => {
        try {
          lastWelcomeKey = `${welcome.id}:${welcome.checkedInAt}`;
          const msgPayload = `event: welcome\ndata: ${JSON.stringify(welcome)}\n\n`;
          controller.enqueue(encoder.encode(msgPayload));
        } catch (err) {
          // Stream might be closed
        }
      };

      const eventName = `welcome:${eventId}`;
      lcdBus.on(eventName, onWelcome);

      // 2b. Cross-instance DB check every 1.2s in case verify API ran on another Lambda
      const dbSyncInterval = setInterval(async () => {
        try {
          const latestState = await getLcdState(eventId, token);
          const welcome = latestState?.activeWelcome;
          if (!welcome) return;
          const key = `${welcome.id}:${welcome.checkedInAt}`;
          if (key !== lastWelcomeKey) {
            lastWelcomeKey = key;
            controller.enqueue(encoder.encode(`event: welcome\ndata: ${JSON.stringify(welcome)}\n\n`));
          }
        } catch {
          // Ignore transient polling errors inside SSE stream
        }
      }, 1200);

      // 3. Heartbeat ping every 15 seconds
      const heartbeatInterval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": heartbeat\n\n"));
        } catch {
          clearInterval(heartbeatInterval);
        }
      }, 15000);

      // Clean up on client disconnect
      request.signal.addEventListener("abort", () => {
        lcdBus.off(eventName, onWelcome);
        clearInterval(dbSyncInterval);
        clearInterval(heartbeatInterval);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
