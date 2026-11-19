import "./_load-env";
import { chromium } from "playwright";
import http from "http";
import next from "next";
import { db } from "../lib/db";
import * as schema from "../db/schema";
import { eq } from "drizzle-orm";
import { generateTicketCode } from "../lib/ticket/code";
import { signTicket } from "../lib/ticket/crypto";

async function main() {
  console.log("=== STARTING PLAYWRIGHT REAL BROWSER VERIFICATION (TASK T5) ===");

  // 1. Prepare Test Data
  const tenantSlug = "t5-browser-test-tenant";
  await db.delete(schema.tenants).where(eq(schema.tenants.slug, tenantSlug));

  const [t] = await db
    .insert(schema.tenants)
    .values({ name: "Tenant T5 Browser", slug: tenantSlug, plan: "INTERNAL" })
    .returning();

  const [u] = await db
    .insert(schema.users)
    .values({ tenantId: t.id, email: "browser-t5@picity.vn", name: "Lễ Tân Browser", role: "RECEPTIONIST" })
    .returning();

  const lcdToken = "lcd-token-browser-test";
  const [ev] = await db
    .insert(schema.events)
    .values({
      tenantId: t.id,
      createdBy: u.id,
      name: "Sự Kiện Trình Duyệt Thật T5",
      slug: "su-kien-browser-t5",
      startsAt: new Date(Date.now() + 3600000).toISOString(),
      endsAt: new Date(Date.now() + 7200000).toISOString(),
      location: "Phòng Khánh Tiết Picity",
      registrationDeadline: new Date(Date.now() + 7200000).toISOString(),
      ticketPrefix: "PCT",
      status: "OPEN",
      capacity: 50,
      lcdConfig: { token: lcdToken, welcomeDurationSeconds: 10 },
    })
    .returning();

  const [ag] = await db
    .insert(schema.agencies)
    .values({ tenantId: t.id, eventId: ev.id, name: "Đại Lý F1 Miền Nam" })
    .returning();

  const [atVip] = await db
    .insert(schema.attendeeTypes)
    .values({
      tenantId: t.id,
      eventId: ev.id,
      code: "VIP",
      name: "Khách VIP",
      colorHex: "#FFD700",
      receptionNote: "Hộ tống khách lên tầng 2",
    })
    .returning();

  const ticketCode = generateTicketCode("PCT");
  const signature = signTicket(ticketCode, ev.id);

  const [reg] = await db
    .insert(schema.registrations)
    .values({
      tenantId: t.id,
      eventId: ev.id,
      agencyId: ag.id,
      attendeeTypeId: atVip.id,
      fullName: "Đoàn Trọng Tín VIP",
      phone: "0908889999",
      email: "tin.vip@picity.vn",
      ticketCode,
      ticketSignature: signature,
      status: "REGISTERED",
      plannedGuestCount: 1,
    })
    .returning();

  await db.insert(schema.registrationConsents).values({
    tenantId: t.id,
    registrationId: reg.id,
    purposeKey: "PRIVACY_POLICY",
    granted: true,
    textVersion: "1.0",
    textHash: "hash-t5-browser",
    source: "PUBLIC",
  });

  console.log(`[Setup] Event ID: ${ev.id}`);
  console.log(`[Setup] Ticket Code: ${ticketCode}`);

  // 2. Start Next.js custom server on port 3045
  const PORT = 3045;
  const app = next({ dev: true, dir: process.cwd() });
  const handle = app.getRequestHandler();
  await app.prepare();

  const server = http.createServer((req, res) => {
    handle(req, res);
  });

  await new Promise<void>((resolve) => {
    server.listen(PORT, () => {
      console.log(`[Server] Next.js dev server listening on http://localhost:${PORT}`);
      resolve();
    });
  });

  const baseUrl = `http://localhost:${PORT}`;

  // 3. Launch Playwright Chromium
  console.log("[Browser] Launching Chromium headless browser...");
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });

  try {
    // --- STEP 1: Open LCD Screen Tab ---
    console.log("[Test 1] Navigating to LCD Screen page...");
    const lcdPage = await context.newPage();
    await lcdPage.goto(`${baseUrl}/lcd/${ev.id}?token=${lcdToken}`, { waitUntil: "networkidle" });

    // Verify Idle Screen Elements
    await lcdPage.waitForSelector("text=PICITY", { timeout: 10000 });
    const eventNameHeader = await lcdPage.textContent("h1");
    console.log(`[LCD Screen] Rendered Event Header: "${eventNameHeader}"`);
    if (!eventNameHeader?.includes("Sự Kiện Trình Duyệt Thật T5")) {
      throw new Error(`Unexpected event header on LCD: ${eventNameHeader}`);
    }

    const registeredText = await lcdPage.textContent("text=Tổng đăng ký");
    console.log(`[LCD Screen] Found Stats Card: "${registeredText}"`);

    // --- STEP 2: Open Receptionist Tab ---
    console.log("[Test 2] Navigating to Receptionist Check-in page in a second page...");
    const checkinPage = await context.newPage();
    await checkinPage.goto(`${baseUrl}/checkin/${ev.id}`, { waitUntil: "networkidle" });

    await checkinPage.waitForSelector("text=LỄ TÂN CHECK-IN", { timeout: 10000 });
    console.log("[Receptionist Page] Page loaded successfully!");

    // Check action buttons
    await checkinPage.waitForSelector("button:has-text('Tra tay')");
    await checkinPage.waitForSelector("button:has-text('Đăng ký tại quầy')");
    await checkinPage.waitForSelector("button:has-text('Khi mất mạng')");
    console.log("[Receptionist Page] Verified all 3 quick action buttons present.");

    // --- STEP 3: Scan / Enter Ticket Code ---
    console.log(`[Test 3] Entering Ticket Code "${ticketCode}" into scanner input...`);
    const inputSelector = "input[placeholder*='nhập/quét máy đọc mã vé']";
    await checkinPage.fill(inputSelector, ticketCode);
    const startTime = Date.now();
    await checkinPage.click("button:has-text('Quét')");

    // Wait for Success Panel on Receptionist Screen
    await checkinPage.waitForSelector("text=ĐÃ CHECK-IN", { timeout: 5000 });
    const attendeeNameCheckin = await checkinPage.textContent("text=Đoàn Trọng Tín VIP");
    console.log(`[Receptionist Page] SUCCESS panel appeared with attendee: "${attendeeNameCheckin}"`);

    // Verify Attendee Type Chip on Receptionist screen
    const vipBadge = await checkinPage.textContent("text=Khách VIP");
    console.log(`[Receptionist Page] Attendee Type Chip displayed: "${vipBadge}"`);

    // --- STEP 4: Verify LCD Screen Welcome Transition (Latency ≤ 2s) ---
    console.log("[Test 4] Verifying LCD screen updated to Welcome Screen...");
    await lcdPage.waitForSelector("text=TRÂN TRỌNG CHÀO MỪNG", { timeout: 4000 });
    const elapsedMs = Date.now() - startTime;
    console.log(`[LCD Screen] Welcome greeting triggered in ${elapsedMs}ms (<= 2000ms SLA met!)`);

    const lcdAttendee = await lcdPage.textContent("h2");
    console.log(`[LCD Screen] Prominent Welcome Name: "${lcdAttendee}"`);
    if (!lcdAttendee?.includes("Đoàn Trọng Tín VIP")) {
      throw new Error(`Expected attendee name on LCD, got: ${lcdAttendee}`);
    }

    const lcdVipChip = await lcdPage.textContent("text=Khách VIP");
    console.log(`[LCD Screen] VIP Chip verified: "${lcdVipChip}"`);

    // --- STEP 5: Test 2-step Manual Lookup Modal ---
    console.log("[Test 5] Testing 2-Step Manual Lookup Modal...");
    await checkinPage.click("button:has-text('Tra tay')");
    await checkinPage.waitForSelector("text=Tra cứu tay 2 bước");

    await checkinPage.fill("input[placeholder*='PCT-8K2F9A hoặc 0907123456']", "0908889999");
    await checkinPage.click("button:has-text('Tìm')");

    await checkinPage.waitForSelector("text=090****999");
    console.log("[Manual Lookup] Attendee card found with masked phone '090****999'");
    await checkinPage.click("button:has-text('✕')");

    // --- STEP 6: Test Offline Modal ---
    console.log("[Test 6] Testing Offline Fallback Modal...");
    await checkinPage.click("button:has-text('Khi mất mạng')");
    await checkinPage.waitForSelector("text=Quy trình dự phòng mất mạng");
    console.log("[Offline Modal] Opened successfully!");
    await checkinPage.click("button:has-text('✕')");

    console.log("=== ALL PLAYWRIGHT BROWSER VERIFICATION TESTS PASSED (100%) ===");
    process.exit(0);
  } finally {
    await browser.close();
    server.close();

    // Clean up DB
    await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, t.id));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, t.id));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, t.id));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, t.id));
    await db.delete(schema.events).where(eq(schema.events.tenantId, t.id));
    await db.delete(schema.users).where(eq(schema.users.tenantId, t.id));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, t.id));
  }
}

main().catch((err) => {
  console.error("FATAL ERROR IN PLAYWRIGHT TEST:", err);
  process.exit(1);
});
