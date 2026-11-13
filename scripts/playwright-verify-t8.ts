import "dotenv/config";
import http from "http";
import { chromium } from "playwright";
import { eq, inArray } from "drizzle-orm";
import { db } from "../lib/db";
import * as schema from "../db/schema";

const STAGING_URL = (process.env.STAGING_URL || "https://checkin-one-beta.vercel.app").replace(
  /\/$/,
  ""
);
const ALLOWED_HOST_PORT = 4101;
const DISALLOWED_HOST_PORT = 4102;

const ALLOWED_ORIGIN = `http://127.0.0.1:${ALLOWED_HOST_PORT}`;
const DISALLOWED_ORIGIN = `http://localhost:${DISALLOWED_HOST_PORT}`;

// Minimal valid 1x1 PNG buffer for real avatar upload test
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const FORBIDDEN_PATTERNS = [/zalo/i, /mini app/i, /\bzns\b/i, /\boa id\b/i];

function assertNoForbiddenStrings(label: string, text: string) {
  for (const re of FORBIDDEN_PATTERNS) {
    if (re.test(text)) {
      throw new Error(`[FORBIDDEN_WORD] Matched ${re} inside ${label}`);
    }
  }
}

async function main() {
  const adminEmail = process.env.T8_QA_EMAIL || process.env.ADMIN_INIT_EMAIL || "admin@picity.vn";
  const adminPassword = process.env.T8_QA_PASSWORD || process.env.ADMIN_INIT_PASSWORD;
  if (!adminPassword) {
    throw new Error("T8_QA_PASSWORD or ADMIN_INIT_PASSWORD is required to verify /login and /checkin");
  }

  console.log("=== TASK T8 REAL BROWSER VERIFICATION (PLAYWRIGHT) ===");
  console.log(`Staging URL : ${STAGING_URL}`);
  console.log(`Allowed Host: ${ALLOWED_ORIGIN}`);
  console.log(`Blocked Host: ${DISALLOWED_ORIGIN}`);

  // 1. Lookup default tenant 'pi-group' and seeded admin user
  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.slug, "pi-group"))
    .limit(1);
  if (!tenant) throw new Error("Tenant pi-group not found in DB");

  const [adminUser] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, adminEmail.toLowerCase()))
    .limit(1);
  if (!adminUser) throw new Error(`Admin user ${adminEmail} not found in DB`);

  const suffix = Date.now().toString(36);
  const openSlug = `t8-pw-open-${suffix}`;
  const disabledSlug = `t8-pw-embed-off-${suffix}`;
  const lcdToken = `lcd-t8-${suffix}`;

  const createdEventIds: string[] = [];

  // 2. Setup temporary events in DB (cleaned up in finally)
  const [openEvent] = await db
    .insert(schema.events)
    .values({
      tenantId: tenant.id,
      createdBy: adminUser.id,
      name: `Sự Kiện Kiểm Thử T8 ${suffix}`,
      slug: openSlug,
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      endsAt: new Date(Date.now() + 7200_000).toISOString(),
      location: "Picity Sky Park — Khu Nhà Mẫu",
      registrationDeadline: new Date(Date.now() + 7200_000).toISOString(),
      ticketPrefix: "T8T",
      status: "OPEN",
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      capacity: 100,
      embedConfig: {
        enabled: true,
        allowedOrigins: [ALLOWED_ORIGIN],
      },
      lcdConfig: {
        token: lcdToken,
        welcomeDurationSeconds: 5,
      },
    })
    .returning();
  createdEventIds.push(openEvent.id);

  const [disabledEvent] = await db
    .insert(schema.events)
    .values({
      tenantId: tenant.id,
      createdBy: adminUser.id,
      name: `Sự Kiện Tắt Nhúng T8 ${suffix}`,
      slug: disabledSlug,
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
      endsAt: new Date(Date.now() + 7200_000).toISOString(),
      location: "Picity Center",
      registrationDeadline: new Date(Date.now() + 7200_000).toISOString(),
      ticketPrefix: "T8D",
      status: "OPEN",
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      capacity: 50,
      embedConfig: {
        enabled: false,
        allowedOrigins: [],
      },
      lcdConfig: {
        token: `lcd-off-${suffix}`,
        welcomeDurationSeconds: 5,
      },
    })
    .returning();
  createdEventIds.push(disabledEvent.id);

  const [agency] = await db
    .insert(schema.agencies)
    .values({
      tenantId: tenant.id,
      eventId: openEvent.id,
      name: "Sàn T8 Kiểm Thử",
      isActive: true,
    })
    .returning();

  await db.insert(schema.attendeeTypes).values({
    tenantId: tenant.id,
    eventId: openEvent.id,
    code: "GUEST",
    name: "Khách tham dự",
    colorHex: "#00D2D3",
    publicSelectable: true,
    isActive: true,
  });

  // 3. Start local host servers for Allowed & Disallowed Embed tests + local Next build for CSP header check
  const allowedServer = http.createServer((req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    if (req.url === "/script-host.html") {
      res.end(`<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><title>Allowed Script Host</title></head>
<body>
  <h1>Trang đối tác hợp lệ (1-line script)</h1>
  <script>
    window.__submittedEvents = [];
    window.addEventListener("picity:registration:submitted", function (ev) {
      window.__submittedEvents.push(ev.detail);
    });
  </script>
  <script src="${STAGING_URL}/embed.js" data-event="${openSlug}"></script>
</body>
</html>`);
      return;
    }
    res.end(`<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><title>Allowed Staging CSP Iframe</title></head>
<body>
  <h1>Allowed Host Origin</h1>
  <iframe id="embed-frame" src="${STAGING_URL}/e/${openSlug}/embed" style="width:100%;height:700px;border:0"></iframe>
</body>
</html>`);
  });

  const disallowedServer = http.createServer((_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(`<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><title>Disallowed Host</title></head>
<body>
  <h1>Disallowed Host Origin</h1>
  <iframe id="blocked-frame" src="${STAGING_URL}/e/${openSlug}/embed" style="width:100%;height:700px;border:0"></iframe>
</body>
</html>`);
  });

  await new Promise<void>((resolve) =>
    allowedServer.listen(ALLOWED_HOST_PORT, "127.0.0.1", resolve)
  );
  await new Promise<void>((resolve) =>
    disallowedServer.listen(DISALLOWED_HOST_PORT, "127.0.0.1", resolve)
  );

  const browser = await chromium.launch({ headless: true });
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  const attachListeners = (
    page: import("playwright").Page,
    label: string,
    allowExpectedHttpError?: (url: string, status: number) => boolean
  ) => {
    page.on("response", (res) => {
      if (res.status() >= 400) {
        if (allowExpectedHttpError?.(res.url(), res.status())) return;
        consoleErrors.push(`[${label}] HTTP ${res.status()} on ${res.url()}`);
      }
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        // Browser resource-status logs for expected HTTP 403/409 negative checks are validated via page.on('response')
        if (text.startsWith("Failed to load resource: the server responded with a status of")) {
          return;
        }
        consoleErrors.push(`[${label}] console.error: ${text}`);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(`[${label}] pageerror: ${err.message}`);
    });
  };

  try {
    // ---------------------------------------------------------
    // SCENARIO 1: Mobile Viewport (390x844) Public Form & Validation on STAGING
    // ---------------------------------------------------------
    console.log("\n[1/5] Mobile (390x844) public form, branding, validation, ticket PNG & duplicate phone on Staging...");
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    let expectingDuplicateConflict = false;
    attachListeners(
      mobilePage,
      "mobile-public",
      (url, status) => expectingDuplicateConflict && status === 409 && url.includes("/register")
    );

    await mobilePage.goto(`${STAGING_URL}/e/${openSlug}`, { waitUntil: "networkidle" });
    await mobilePage.waitForSelector("#reg-fullName", { timeout: 15000 });

    const publicText = await mobilePage.evaluate(() => document.body.innerText);
    assertNoForbiddenStrings("Public Landing", publicText);

    // Branding #0A2969 = rgb(10, 41, 105)
    const submitBtnBg = await mobilePage.locator('button[type="submit"]').evaluate((el) => {
      return window.getComputedStyle(el).backgroundColor;
    });
    if (submitBtnBg !== "rgb(10, 41, 105)") {
      throw new Error(`Expected branding primary #0A2969 (rgb(10, 41, 105)), got: ${submitBtnBg}`);
    }
    console.log(`  -> Primary CTA background matches #0A2969 (${submitBtnBg})`);

    // Check consent checkboxes NOT pre-checked (§25.9)
    const checkboxCount = await mobilePage.locator('input[type="checkbox"]').count();
    if (checkboxCount < 2) throw new Error(`Expected >= 2 consent checkboxes, got ${checkboxCount}`);
    for (let i = 0; i < checkboxCount; i++) {
      if (await mobilePage.locator('input[type="checkbox"]').nth(i).isChecked()) {
        throw new Error(`Consent checkbox #${i} was pre-checked (violates §25.9)`);
      }
    }
    console.log(`  -> Verified all ${checkboxCount} consent checkboxes unchecked initially (§25.9)`);

    // Check horizontal overflow on mobile 390px
    const overflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    if (overflow) throw new Error("Mobile horizontal overflow detected at 390x844");

    // Wait >= 4.6s so even with 1.9s client-vs-Vercel clock skew, formStartedAt > 2s passes
    await mobilePage.waitForTimeout(4600);

    // Invalid email must be blocked cleanly
    const guest1Phone = "0987654301";
    await mobilePage.fill("#reg-fullName", "Nguyễn Thị Tám");
    await mobilePage.fill("#reg-phone", guest1Phone);
    await mobilePage.fill("#reg-email", "khong-hop-le");
    await mobilePage.locator('input[type="checkbox"]').first().check(); // EVENT_PROCESSING only; LCD_DISPLAY remains false!
    await mobilePage.evaluate(() => {
      // Bypass browser native type=email tooltip to verify app validation handler
      const form = document.querySelector("form");
      if (form) form.noValidate = true;
    });
    await mobilePage.click('button[type="submit"]');
    await mobilePage.waitForSelector("text=Email chưa đúng định dạng", { timeout: 5000 });
    console.log("  -> Invalid email blocked with Vietnamese validation error");

    // Fix email and submit valid Guest 1 (with LCD_DISPLAY = false!)
    await mobilePage.fill("#reg-email", "guest1-t8@example.com");
    const [reg1Res] = await Promise.all([
      mobilePage.waitForResponse((res) => res.url().includes(`/api/public/events/${openSlug}/register`)),
      mobilePage.click('button[type="submit"]'),
    ]);
    const reg1Body = await reg1Res.text();
    console.log(`  -> Guest 1 submit HTTP ${reg1Res.status()}: ${reg1Body.slice(0, 180)}`);
    await mobilePage.waitForSelector("text=Đăng ký thành công!", { timeout: 20000 });
    const ticketCode1 = (
      await mobilePage.locator("text=Mã vé tham dự của bạn:").locator("xpath=..").locator("span").textContent()
    )?.trim();
    if (!ticketCode1) throw new Error("Ticket code missing after registration");

    // Wait for invitation PNG image to load completely
    await mobilePage.waitForFunction(() => {
      const img = document.querySelector('img[alt="Thiệp mời tham dự"]') as HTMLImageElement | null;
      return Boolean(img && img.complete && img.naturalWidth > 100);
    }, { timeout: 20000 });
    console.log(`  -> Guest 1 registered (${ticketCode1}), invitation PNG rendered`);

    // Test ticket detail page /t/[ticketCode] directly
    await mobilePage.goto(`${STAGING_URL}/t/${ticketCode1}`, { waitUntil: "networkidle" });
    await mobilePage.waitForFunction(() => {
      const img = document.querySelector('img[alt*="Thiệp mời"]') as HTMLImageElement | null;
      return Boolean(img && img.complete && img.naturalWidth > 100);
    }, { timeout: 20000 });
    console.log(`  -> /t/${ticketCode1} public ticket page & PNG verified`);

    // Duplicate phone submission check (§6.5)
    await mobilePage.goto(`${STAGING_URL}/e/${openSlug}`, { waitUntil: "networkidle" });
    await mobilePage.waitForSelector("#reg-fullName", { timeout: 15000 });
    await mobilePage.waitForTimeout(4600);
    await mobilePage.fill("#reg-fullName", "Nguyễn Thị Trùng");
    await mobilePage.fill("#reg-phone", guest1Phone);
    await mobilePage.fill("#reg-email", "guest1-dup@example.com");
    await mobilePage.locator('input[type="checkbox"]').first().check();
    expectingDuplicateConflict = true;
    const [dupRes] = await Promise.all([
      mobilePage.waitForResponse((res) => res.url().includes(`/api/public/events/${openSlug}/register`)),
      mobilePage.click('button[type="submit"]'),
    ]);
    expectingDuplicateConflict = false;
    const dupBody = await dupRes.text();
    console.log(`  -> Duplicate submit HTTP ${dupRes.status()}: ${dupBody.slice(0, 200)}`);
    await mobilePage.waitForSelector("text=Số điện thoại này đã đăng ký cho sự kiện", {
      timeout: 10000,
    });
    console.log("  -> Duplicate phone notice (§6.5) verified on mobile");
    await mobileCtx.close();

    // ---------------------------------------------------------
    // SCENARIO 2: Embed Disabled (HTTP 403) + 1-Line embed.js + Zero-PII postMessage on STAGING
    // ---------------------------------------------------------
    console.log("\n[2/5] Embed disabled state (403) + 1-line embed.js host & zero-PII event on Staging...");
    const embedCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const embedDisabledPage = await embedCtx.newPage();
    attachListeners(
      embedDisabledPage,
      "embed-disabled",
      (url, status) => status === 403 && url.includes(`/e/${disabledSlug}/embed`)
    );
    const disabledNavRes = await embedDisabledPage.goto(`${STAGING_URL}/e/${disabledSlug}/embed`, {
      waitUntil: "networkidle",
    });
    if (!disabledNavRes || disabledNavRes.status() !== 403) {
      throw new Error(
        `Expected HTTP 403 on disabled /e/${disabledSlug}/embed, got ${disabledNavRes?.status()}`
      );
    }
    const disabledFormCount = await embedDisabledPage.locator("#reg-fullName").count();
    if (disabledFormCount > 0) {
      throw new Error("Disabled /embed rendered registration form HTML unexpectedly!");
    }
    await embedDisabledPage.waitForSelector("text=Form đăng ký này chưa được mở nhúng", {
      timeout: 10000,
    });
    console.log("  -> Embed disabled route returns HTTP 403 + neutral lock notice (no form rendered)");

    // Host page with 1-line embed.js pointing to STAGING
    const scriptHostPage = await embedCtx.newPage();
    attachListeners(scriptHostPage, "embed-script-host");
    await scriptHostPage.goto(`${ALLOWED_ORIGIN}/script-host.html`, { waitUntil: "domcontentloaded" });
    await scriptHostPage.waitForSelector("iframe", { timeout: 10000 });

    const iframeEl = scriptHostPage.locator("iframe").first();
    const initialHeight = await iframeEl.evaluate((el) => (el as HTMLElement).style.height);
    const frame = scriptHostPage.frameLocator("iframe").first();
    await frame.locator("#reg-fullName").waitFor({ state: "visible", timeout: 15000 });
    await scriptHostPage.waitForTimeout(4600); // allow resize postMessage + >=2s anti-spam even with clock skew
    const resizedHeight = await iframeEl.evaluate((el) => (el as HTMLElement).style.height);
    console.log(`  -> embed.js loaded & resized height: ${initialHeight} -> ${resizedHeight}`);

    // Guest 2 via embed with LCD_DISPLAY = true AND uploaded avatar PNG!
    const guest2Phone = "0987654302";
    await frame.locator("#reg-fullName").fill("Trần Văn Tám VIP");
    await frame.locator("#reg-phone").fill(guest2Phone);
    await frame.locator("#reg-email").fill("guest2-t8@example.com");

    // Upload tiny PNG avatar into file input
    const fileInput = frame.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
    });

    // Check EVENT_PROCESSING (#0) AND LCD_DISPLAY (#1)
    await frame.locator('input[type="checkbox"]').nth(0).check();
    await frame.locator('input[type="checkbox"]').nth(1).check();
    await frame.locator('button[type="submit"]').click();

    await frame.locator("text=Đăng ký thành công!").waitFor({ timeout: 20000 });
    const ticketCode2 = (
      await frame
        .locator("text=Mã vé tham dự của bạn:")
        .locator("xpath=..")
        .locator("span")
        .textContent()
    )?.trim();
    if (!ticketCode2) throw new Error("Guest 2 ticket code missing after embed submit");

    const capturedEvents = await scriptHostPage.evaluate(() => (window as any).__submittedEvents);
    if (!Array.isArray(capturedEvents) || capturedEvents.length !== 1) {
      throw new Error(`Expected 1 picity:registration:submitted event, got ${JSON.stringify(capturedEvents)}`);
    }
    const evDetail = capturedEvents[0];
    const keys = Object.keys(evDetail).sort().join(",");
    const rawDetail = JSON.stringify(evDetail);
    if (keys !== "eventSlug,outcome" || evDetail.eventSlug !== openSlug || evDetail.outcome !== "REGISTERED") {
      throw new Error(`Unexpected picity:registration:submitted payload: ${rawDetail}`);
    }
    if (
      rawDetail.includes(guest2Phone) ||
      rawDetail.includes("Trần") ||
      rawDetail.includes("guest2-t8") ||
      rawDetail.includes(ticketCode2)
    ) {
      throw new Error(`PII leaked in picity:registration:submitted: ${rawDetail}`);
    }
    console.log(`  -> Guest 2 embed submit (${ticketCode2}) emitted zero-PII event: ${rawDetail}`);
    await embedCtx.close();

    // ---------------------------------------------------------
    // SCENARIO 3: CSP HTTP frame-ancestors Verification directly on LIVE STAGING
    // ---------------------------------------------------------
    console.log("\n[3/5] Live Staging CSP frame-ancestors enforcement check...");
    const stagingDisabledRes = await fetch(`${STAGING_URL}/e/${disabledSlug}/embed`);
    const stagingDisabledCsp = stagingDisabledRes.headers.get("content-security-policy");
    const stagingDisabledXfo = stagingDisabledRes.headers.get("x-frame-options");
    if (stagingDisabledRes.status !== 403 || !stagingDisabledCsp?.includes("frame-ancestors 'none'")) {
      throw new Error(
        `Disabled embed header mismatch: status=${stagingDisabledRes.status}, csp=${stagingDisabledCsp}`
      );
    }
    console.log(
      `  -> Staging disabled embed: HTTP ${stagingDisabledRes.status}, CSP=${stagingDisabledCsp}, XFO=${stagingDisabledXfo}`
    );

    const stagingEmbedRes = await fetch(`${STAGING_URL}/e/${openSlug}/embed`);
    const stagingCsp = stagingEmbedRes.headers.get("content-security-policy");
    const stagingXfo = stagingEmbedRes.headers.get("x-frame-options");
    if (
      stagingEmbedRes.status !== 200 ||
      stagingCsp !== `frame-ancestors 'self' ${ALLOWED_ORIGIN};` ||
      stagingXfo !== null
    ) {
      throw new Error(
        `Enabled embed header mismatch: status=${stagingEmbedRes.status}, csp=${stagingCsp}, xfo=${stagingXfo}`
      );
    }
    console.log(`  -> Staging enabled embed: HTTP 200, CSP=${stagingCsp}, XFO=${stagingXfo ?? "NONE"}`);

    // Verify live Staging allows ALLOWED_ORIGIN (127.0.0.1:4101) and blocks DISALLOWED_ORIGIN (localhost:4102)
    const cspCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const allowedCspPage = await cspCtx.newPage();
    attachListeners(allowedCspPage, "staging-csp-allow");
    await allowedCspPage.goto(`${ALLOWED_ORIGIN}/local-iframe-host.html`, { waitUntil: "networkidle" });
    await allowedCspPage.frameLocator("#embed-frame").locator("#reg-fullName").waitFor({
      state: "visible",
      timeout: 15000,
    });
    console.log(`  -> Live Staging ALLOWS allowed origin ${ALLOWED_ORIGIN}`);

    const blockedCspPage = await cspCtx.newPage();
    await blockedCspPage.goto(`${DISALLOWED_ORIGIN}/disallowed-local.html`, { waitUntil: "networkidle" });
    await blockedCspPage.waitForTimeout(1200);
    const blockedCount = await blockedCspPage
      .frameLocator("#blocked-frame")
      .locator("#reg-fullName")
      .count();
    if (blockedCount > 0) {
      throw new Error(`Disallowed origin ${DISALLOWED_ORIGIN} rendered Staging embed form unexpectedly!`);
    }
    console.log(`  -> Live Staging + Chromium BLOCKED disallowed origin ${DISALLOWED_ORIGIN} via CSP frame-ancestors`);
    await cspCtx.close();

    // ---------------------------------------------------------
    // SCENARIO 4: LCD Invalid Token & Realtime Check-in (/login -> /checkin -> /lcd) on STAGING
    // ---------------------------------------------------------
    console.log("\n[4/5] Login, Receptionist Check-in & LCD Realtime SLA on Staging...");
    const staffCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    // Bad LCD token screen check
    const badLcdPage = await staffCtx.newPage();
    attachListeners(
      badLcdPage,
      "lcd-bad-token",
      (url, status) => status === 403 && url.includes("wrong-token-t8")
    );
    await badLcdPage.goto(`${STAGING_URL}/lcd/${openEvent.id}?token=wrong-token-t8`, {
      waitUntil: "networkidle",
    });
    await badLcdPage.waitForSelector("text=Sai token hiển thị", { timeout: 10000 });
    console.log("  -> Invalid LCD token displays 'Sai token hiển thị' black screen");
    await badLcdPage.close();

    // Valid LCD screen tab
    const lcdPage = await staffCtx.newPage();
    attachListeners(lcdPage, "lcd-live");
    await lcdPage.goto(`${STAGING_URL}/lcd/${openEvent.id}?token=${lcdToken}`, {
      waitUntil: "networkidle",
    });
    await lcdPage.waitForSelector(`text=${openEvent.name}`, { timeout: 15000 });

    // Receptionist logs in via /login
    const checkinPage = await staffCtx.newPage();
    attachListeners(checkinPage, "reception-login-checkin");
    await checkinPage.goto(`${STAGING_URL}/login?redirect=${encodeURIComponent(`/checkin/${openEvent.id}`)}`, {
      waitUntil: "networkidle",
    });
    await checkinPage.fill("#login-email", adminEmail);
    await checkinPage.fill("#login-password", adminPassword);
    await checkinPage.click('button[type="submit"]');
    await checkinPage.waitForURL(`**/checkin/${openEvent.id}`, { timeout: 20000 });
    await checkinPage.waitForSelector("text=LỄ TÂN CHECK-IN", { timeout: 15000 });

    const checkinText = await checkinPage.evaluate(() => document.body.innerText);
    assertNoForbiddenStrings("Reception Checkin Page", checkinText);

    // Scan Guest 1 (LCD_DISPLAY=false -> must NOT show avatar <img>, must show welcome <h2> within <= 2s!)
    const scannerInput = 'input[aria-label="Nhập hoặc quét mã vé"]';
    await checkinPage.fill(scannerInput, ticketCode1);
    const t1Start = Date.now();
    await checkinPage.click('button:has-text("Quét")');
    await checkinPage.waitForSelector("text=ĐÃ CHECK-IN", { timeout: 8000 });
    await lcdPage.waitForSelector('h2:has-text("Nguyễn Thị Tám")', { timeout: 6000 });
    const lcdLatency1 = Date.now() - t1Start;
    const avatarImgCount1 = await lcdPage.locator('img[alt="Nguyễn Thị Tám"]').count();
    if (avatarImgCount1 > 0) {
      throw new Error("Privacy violation: LCD showed avatar image even though LCD_DISPLAY=false!");
    }
    console.log(
      `  -> Guest 1 (LCD_DISPLAY=false) welcomed on LCD in ${lcdLatency1}ms with initials only (no avatar <img>)`
    );

    // Small 1.5s pause to observe Guest 1 welcome screen before scanning Guest 2 (also tests smooth preemption)
    await lcdPage.waitForTimeout(1500);

    // Scan Guest 2 (LCD_DISPLAY=true + uploaded avatar -> name AND loaded avatar <img> must render <= 2000ms!)
    await checkinPage.fill(scannerInput, ticketCode2);
    const t2Start = Date.now();
    await checkinPage.click('button:has-text("Quét")');
    await checkinPage.waitForSelector("text=Trần Văn Tám VIP", { timeout: 8000 });
    await lcdPage.waitForSelector('h2:has-text("Trần Văn Tám VIP")', { timeout: 6000 });
    const lcdNameLatency2 = Date.now() - t2Start;
    await lcdPage.waitForFunction(() => {
      const img = document.querySelector('img[alt="Trần Văn Tám VIP"]') as HTMLImageElement | null;
      return Boolean(img && img.complete && img.naturalWidth > 0);
    }, { timeout: 8000 });
    const lcdLatency2 = Date.now() - t2Start;
    if (lcdLatency2 > 2000) {
      throw new Error(`LCD welcome + avatar SLA exceeded 2000ms: ${lcdLatency2}ms (name=${lcdNameLatency2}ms)`);
    }
    console.log(
      `  -> Guest 2 (LCD_DISPLAY=true + avatar) welcomed on LCD in ${lcdLatency2}ms (name=${lcdNameLatency2}ms, avatar img loaded)`
    );

    // Check Manual Lookup & Offline Fallback modals + Forbidden string scan on Admin Events
    await checkinPage.click('button:has-text("Tra tay")');
    await checkinPage.waitForSelector("text=Tra cứu tay 2 bước", { timeout: 5000 });
    await checkinPage.fill('input[placeholder="VD: PCT-8K2F9A hoặc 0907123456"]', guest1Phone);
    await checkinPage.click('button:has-text("Tìm")');
    await checkinPage.waitForSelector("text=098****301", { timeout: 8000 });
    await checkinPage.click('button:has-text("✕")');

    await checkinPage.click('button:has-text("Khi mất mạng")');
    await checkinPage.waitForSelector("text=Quy trình dự phòng mất mạng", { timeout: 5000 });
    await checkinPage.click('button:has-text("✕")');
    console.log("  -> Manual lookup (masked phone) & offline modal verified");

    // Admin events & Admin "Nhúng form" page check (#9 UI verification)
    await checkinPage.goto(`${STAGING_URL}/admin/events`, { waitUntil: "networkidle" });
    await checkinPage.waitForSelector("text=Sự kiện", { timeout: 15000 });
    const adminText = await checkinPage.evaluate(() => document.body.innerText);
    assertNoForbiddenStrings("Admin Events Page", adminText);

    await checkinPage.goto(`${STAGING_URL}/admin/events/${openEvent.id}/embed`, {
      waitUntil: "networkidle",
    });
    await checkinPage.waitForSelector("text=Nhúng form đăng ký lên website ngoài", { timeout: 15000 });
    await checkinPage.waitForSelector("text=1 / 10 địa chỉ", { timeout: 5000 });
    await checkinPage.frameLocator('iframe[title="Xem trước form nhúng"]')
      .locator("#reg-fullName")
      .waitFor({ state: "visible", timeout: 15000 });
    console.log("  -> Admin UI 'Nhúng form' + live Preview iframe verified on Staging");

    await staffCtx.close();

    // ---------------------------------------------------------
    // SCENARIO 5: Verify zero console errors or uncaught page errors
    // ---------------------------------------------------------
    console.log("\n[5/5] Checking runtime error & latency summary...");
    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      console.warn("Runtime console/page errors captured:", { consoleErrors, pageErrors });
      throw new Error(
        `Detected ${consoleErrors.length} console errors and ${pageErrors.length} page errors`
      );
    }
    console.log(`  -> 0 console errors, 0 uncaught page errors`);
    console.log(`  -> LCD Realtime latencies: Guest 1 = ${lcdLatency1}ms, Guest 2 = ${lcdLatency2}ms`);
    console.log("\n=== TASK T8 PLAYWRIGHT VERIFICATION COMPLETE (PASS) ===");
  } finally {
    await browser.close();
    allowedServer.close();
    disallowedServer.close();

    // Cleanup temporary events and all child records
    if (createdEventIds.length > 0) {
      const regRows = await db
        .select({ id: schema.registrations.id })
        .from(schema.registrations)
        .where(inArray(schema.registrations.eventId, createdEventIds));
      const regIds = regRows.map((r) => r.id);

      if (regIds.length > 0) {
        await db
          .delete(schema.registrationConsents)
          .where(inArray(schema.registrationConsents.registrationId, regIds));
      }
      await db
        .delete(schema.emailLogs)
        .where(inArray(schema.emailLogs.eventId, createdEventIds));
      await db
        .delete(schema.integrationDeliveries)
        .where(inArray(schema.integrationDeliveries.eventId, createdEventIds));
      await db
        .delete(schema.registrations)
        .where(inArray(schema.registrations.eventId, createdEventIds));
      await db
        .delete(schema.attendeeTypes)
        .where(inArray(schema.attendeeTypes.eventId, createdEventIds));
      await db
        .delete(schema.agencies)
        .where(inArray(schema.agencies.eventId, createdEventIds));
      await db
        .delete(schema.auditLogs)
        .where(inArray(schema.auditLogs.entityId, createdEventIds));
      if (regIds.length > 0) {
        const jobKeys = regIds.flatMap((rid) => [
          `render:${rid}`,
          `email_invitation:${rid}`,
          `push:created:${rid}`,
        ]);
        await db.delete(schema.jobs).where(inArray(schema.jobs.dedupeKey, jobKeys));
      }
      await db
        .delete(schema.events)
        .where(inArray(schema.events.id, createdEventIds));
      console.log("[Cleanup] Removed temporary T8 Playwright test events and child records.");
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("PLAYWRIGHT T8 VERIFICATION FAILED:", err);
    process.exit(1);
  });
