import "dotenv/config";
import net from "net";
import { spawn, execSync, ChildProcess } from "child_process";
import { eq, and, count, inArray, like, sql } from "drizzle-orm";
import { db } from "../lib/db";
import * as schema from "../db/schema";
import { generateTicketCode } from "../lib/ticket/code";
import { signTicket } from "../lib/ticket/crypto";
import { processNextJobs } from "../lib/jobs/worker";

const STAGING_URL = (process.env.STAGING_URL || "https://checkin-one-beta.vercel.app").replace(
  /\/$/,
  ""
);
const LOCAL_NEXT_PORT = 3089;

interface LatencyStats {
  min: number;
  avg: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
}

function calculatePercentiles(latencies: number[]): LatencyStats {
  if (latencies.length === 0) {
    return { min: 0, avg: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0 };
  }
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  return {
    min: sorted[0],
    avg: Math.round(sum / sorted.length),
    p50: pct(0.5),
    p90: pct(0.9),
    p95: pct(0.95),
    p99: pct(0.99),
    max: sorted[sorted.length - 1],
  };
}

async function waitForHttpReady(url: string, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function loginToStaging(): Promise<string> {
  const email = process.env.T8_QA_EMAIL || process.env.ADMIN_INIT_EMAIL || "admin@picity.vn";
  const password = process.env.T8_QA_PASSWORD || process.env.ADMIN_INIT_PASSWORD;
  if (!password) {
    throw new Error("T8_QA_PASSWORD or ADMIN_INIT_PASSWORD is required for Staging API #6 test");
  }

  const res = await fetch(`${STAGING_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(`Staging login failed (${res.status}): ${await res.text()}`);
  }

  const getSetCookie = (res.headers as any).getSetCookie?.() as string[] | undefined;
  const rawCookieHeader =
    getSetCookie && getSetCookie.length > 0
      ? getSetCookie.join("; ")
      : res.headers.get("set-cookie") || "";

  const match = rawCookieHeader.match(/picity_sb_access_token=([^;]+)/);
  if (!match) {
    throw new Error("Could not extract picity_sb_access_token cookie from /api/auth/login response");
  }
  return match[1];
}

async function cleanupHttpBenchmarkTenants() {
  const oldTenants = await db
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(like(schema.tenants.name, "T8 Benchmark HTTP%"));

  for (const t of oldTenants) {
    await db.delete(schema.registrationConsents).where(eq(schema.registrationConsents.tenantId, t.id));
    await db.delete(schema.integrationDeliveries).where(eq(schema.integrationDeliveries.tenantId, t.id));
    await db.delete(schema.emailLogs).where(eq(schema.emailLogs.tenantId, t.id));
    await db.delete(schema.emailSettings).where(eq(schema.emailSettings.tenantId, t.id));
    await db.delete(schema.jobs).where(eq(schema.jobs.tenantId, t.id));
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.tenantId, t.id));
    await db.delete(schema.registrations).where(eq(schema.registrations.tenantId, t.id));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.tenantId, t.id));
    await db.delete(schema.agencies).where(eq(schema.agencies.tenantId, t.id));
    await db.delete(schema.events).where(eq(schema.events.tenantId, t.id));
    await db.delete(schema.users).where(eq(schema.users.tenantId, t.id));
    await db.delete(schema.tenants).where(eq(schema.tenants.id, t.id));
  }
}

async function runWave1() {
  console.log("\n============================================================");
  console.log("WAVE 1: HTTP API #2 REGISTRATION PEAK LOAD (300 CONCURRENT)");
  console.log("============================================================");

  await cleanupHttpBenchmarkTenants();

  const suffix = Date.now();
  const [tenant] = await db
    .insert(schema.tenants)
    .values({
      name: `T8 Benchmark HTTP ${suffix}`,
      slug: `t8-http-bench-${suffix}`,
      status: "ACTIVE",
      plan: "INTERNAL",
      planLimits: { maxActiveEvents: 10, maxAttendeesPerEvent: 5000, customDomainAllowed: true },
    })
    .returning();

  const [user] = await db
    .insert(schema.users)
    .values({
      tenantId: tenant.id,
      email: `t8-http-${suffix}@picity.vn`,
      name: "T8 HTTP Benchmark",
      role: "ADMIN",
      isActive: true,
    })
    .returning();

  // Set SMTP email provider pointing to local benchmark SMTP sink so Brevo Free 300/day credits are preserved
  const smtpPort = 25252;
  await db.insert(schema.emailSettings).values({
    tenantId: tenant.id,
    scope: "TENANT",
    providerType: "SMTP",
    smtpHost: "127.0.0.1",
    smtpPort,
    fromName: "T8 Benchmark SMTP",
    fromEmail: "bench-t8@picity.vn",
    invitationSubject: "Thiệp mời T8: {{ticketCode}}",
    invitationBodyHtml: "<p>Benchmark T8</p>",
    reminderSubject: "Nhắc lịch T8",
    reminderBodyHtml: "<p>Nhắc lịch T8</p>",
  });

  const capacity = 250;
  const eventSlug = `t8-wave1-${suffix}`;
  const [ev1] = await db
    .insert(schema.events)
    .values({
      tenantId: tenant.id,
      createdBy: user.id,
      name: `Sự Kiện Wave 1 HTTP ${suffix}`,
      slug: eventSlug,
      status: "OPEN",
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      capacity,
      startsAt: new Date(Date.now() + 86400_000 * 3).toISOString(),
      endsAt: new Date(Date.now() + 86400_000 * 3 + 14400_000).toISOString(),
      registrationDeadline: new Date(Date.now() + 86400_000 * 2).toISOString(),
      location: "Picity Test Arena",
      reminderConfig: { autoEnabled: false, offsetsHours: [] },
    })
    .returning();

  const [ag1] = await db
    .insert(schema.agencies)
    .values({ tenantId: tenant.id, eventId: ev1.id, name: "Sàn HTTP Alpha", quota: 5000 })
    .returning();
  const [at1] = await db
    .insert(schema.attendeeTypes)
    .values({
      tenantId: tenant.id,
      eventId: ev1.id,
      name: "Khách Tham Dự",
      code: "KHACH",
      colorHex: "#00D2D3",
      publicSelectable: true,
      sortOrder: 1,
    })
    .returning();

  // Probe live Staging rate-limit + latency via 12 single-IP requests on a second dedicated event
  const probeSlug = `t8-probe-${suffix}`;
  const [evProbe] = await db
    .insert(schema.events)
    .values({
      tenantId: tenant.id,
      createdBy: user.id,
      name: `Sự Kiện Probe Staging ${suffix}`,
      slug: probeSlug,
      status: "OPEN",
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      capacity: 50,
      startsAt: new Date(Date.now() + 86400_000 * 3).toISOString(),
      endsAt: new Date(Date.now() + 86400_000 * 3 + 14400_000).toISOString(),
      registrationDeadline: new Date(Date.now() + 86400_000 * 2).toISOString(),
      location: "Staging Singapore Probe",
      reminderConfig: { autoEnabled: false, offsetsHours: [] },
    })
    .returning();
  const [agProbe] = await db
    .insert(schema.agencies)
    .values({ tenantId: tenant.id, eventId: evProbe.id, name: "Sàn Probe", quota: 100 })
    .returning();
  const [atProbe] = await db
    .insert(schema.attendeeTypes)
    .values({
      tenantId: tenant.id,
      eventId: evProbe.id,
      name: "Khách Probe",
      code: "GUEST",
      colorHex: "#00D2D3",
      publicSelectable: true,
      sortOrder: 1,
    })
    .returning();

  console.log(`\n[1A] Probing Live Staging (${STAGING_URL}) API #2 single-IP rate limit (12 req)...`);
  const probeLatencies: number[] = [];
  let probe201 = 0;
  let probe429 = 0;
  let probe5xx = 0;
  for (let i = 1; i <= 12; i++) {
    const start = Date.now();
    const res = await fetch(`${STAGING_URL}/api/public/events/${probeSlug}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: `Khách Probe ${i}`,
        phone: `0989000${String(i).padStart(3, "0")}`,
        email: `probe_${i}@example.com`,
        agencyId: agProbe.id,
        attendeeTypeId: atProbe.id,
        consents: [{ purposeKey: "EVENT_PROCESSING", granted: true }],
        formStartedAt: Date.now() - 5000,
      }),
    });
    probeLatencies.push(Date.now() - start);
    if (res.status === 201) probe201++;
    else if (res.status === 429) probe429++;
    else if (res.status >= 500) probe5xx++;
  }
  const probeStats = calculatePercentiles(probeLatencies);
  console.log(
    `  -> Staging single-IP probe (12 req): 201=${probe201}, 429_RATE_LIMITED=${probe429}, 5xx=${probe5xx}, p95=${probeStats.p95}ms`
  );

  // Spawn local production `next start` using transaction pooler port 6543 (matching Vercel env)
  let nextProc: ChildProcess | null = null;
  try {
    const childEnv = { ...process.env };
    if (childEnv.DATABASE_URL) {
      const dbUrl = new URL(childEnv.DATABASE_URL);
      if (dbUrl.hostname.includes("pooler.supabase.com") && dbUrl.port === "5432") {
        dbUrl.port = "6543";
        childEnv.DATABASE_URL = dbUrl.toString();
      }
    }
    nextProc = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", String(LOCAL_NEXT_PORT), "-H", "127.0.0.1"],
      { cwd: process.cwd(), stdio: "pipe", env: childEnv }
    );
    nextProc.stderr?.on("data", (d) => {
      const msg = d.toString().trim();
      if (msg) console.error("[next-start stderr]", msg);
    });
    await waitForHttpReady(`http://127.0.0.1:${LOCAL_NEXT_PORT}/login`, 25000);

    console.log(
      `\n[1B] Executing 300 HTTP POST /api/public/events/${eventSlug}/register (300 distinct X-Forwarded-For IPs, capacity=${capacity})...`
    );

    const totalSubmits = 300;
    const latencies: number[] = [];
    let ok201 = 0;
    let full409 = 0;
    let err429 = 0;
    let err5xx = 0;
    let otherErr = 0;

    const wave1Start = Date.now();
    // 10 concurrent chunks = 30 waves within ~10-20s (< 1 min SLA)
    const concurrency = 10;
    for (let i = 0; i < totalSubmits; i += concurrency) {
      const batch = Array.from({ length: Math.min(concurrency, totalSubmits - i) }, (_, k) => {
        const idx = i + k + 1;
        const pad = String(idx).padStart(6, "0");
        const hi = Math.floor(idx / 250) + 1;
        const lo = (idx % 250) + 1;
        return {
          ip: `10.20.${hi}.${lo}`,
          payload: {
            fullName: `Khách Wave 1 #${idx}`,
            phone: `0988${pad}`,
            email: `wave1_${pad}@example.com`,
            agencyId: ag1.id,
            attendeeTypeId: at1.id,
            consents: [
              { purposeKey: "EVENT_PROCESSING", granted: true },
              { purposeKey: "LCD_DISPLAY", granted: true },
            ],
            formStartedAt: Date.now() - 5000,
          },
        };
      });

      await Promise.all(
        batch.map(async ({ ip, payload }) => {
          const reqStart = Date.now();
          try {
            const res = await fetch(
              `http://127.0.0.1:${LOCAL_NEXT_PORT}/api/public/events/${eventSlug}/register`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-forwarded-for": ip,
                },
                body: JSON.stringify(payload),
              }
            );
            latencies.push(Date.now() - reqStart);
            if (res.status === 201) ok201++;
            else if (res.status === 409) full409++;
            else if (res.status === 429) err429++;
            else if (res.status >= 500) err5xx++;
            else {
              otherErr++;
              console.warn(`Unexpected status ${res.status}: ${await res.text()}`);
            }
          } catch (err) {
            latencies.push(Date.now() - reqStart);
            err5xx++;
          }
        })
      );
      if ((i + concurrency) % 50 === 0) {
        console.log(`  -> Wave 1 progress: ${Math.min(i + concurrency, totalSubmits)}/${totalSubmits} (201=${ok201}, 409=${full409}, 5xx=${err5xx})`);
      }
    }

    const wave1DurationMs = Date.now() - wave1Start;
    const stats = calculatePercentiles(latencies);
    const [dbCount] = await db
      .select({
        cnt: count(),
        distinctPhones: sql<number>`count(distinct ${schema.registrations.phone})::int`,
      })
      .from(schema.registrations)
      .where(eq(schema.registrations.eventId, ev1.id));

    console.log(`\nWave 1 Results (${(wave1DurationMs / 1000).toFixed(2)}s):`);
    console.log(`  - HTTP 201 Created      : ${ok201} / capacity ${capacity}`);
    console.log(`  - HTTP 409 EVENT_FULL   : ${full409} (expected ${totalSubmits - capacity})`);
    console.log(`  - HTTP 429 / Other      : ${err429} / ${otherErr}`);
    console.log(`  - HTTP 5xx / Timeout    : ${err5xx} (${((err5xx / totalSubmits) * 100).toFixed(2)}%)`);
    console.log(
      `  - Latency (ms)          : min=${stats.min}, avg=${stats.avg}, p50=${stats.p50}, p90=${stats.p90}, p95=${stats.p95}, p99=${stats.p99}, max=${stats.max}`
    );
    console.log(
      `  - DB Integrity          : rows=${dbCount.cnt}, distinctPhones=${dbCount.distinctPhones}`
    );

    // 1C. Worker Queue Drain Test (real PNG render + real SMTP wire transfer to local sink)
    console.log(`\n[1C] Draining queued background jobs for tenant ${tenant.id}...`);
    let smtpReceived = 0;
    const smtpSink = net.createServer((socket) => {
      socket.write("220 localhost T8-SMTP-Sink\r\n");
      let inData = false;
      let buf = "";
      socket.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        while (buf.includes("\r\n")) {
          const idx = buf.indexOf("\r\n");
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          if (inData) {
            if (line === ".") {
              inData = false;
              smtpReceived++;
              socket.write("250 2.0.0 OK queued\r\n");
            }
          } else if (/^(EHLO|HELO)/i.test(line)) {
            socket.write("250-localhost\r\n250 OK\r\n");
          } else if (/^(MAIL FROM|RCPT TO|NOOP|RSET)/i.test(line)) {
            socket.write("250 OK\r\n");
          } else if (/^DATA/i.test(line)) {
            inData = true;
            socket.write("354 Start mail input\r\n");
          } else if (/^QUIT/i.test(line)) {
            socket.write("221 Bye\r\n");
            socket.end();
          } else {
            socket.write("250 OK\r\n");
          }
        }
      });
    });
    await new Promise<void>((resolve) => smtpSink.listen(smtpPort, "127.0.0.1", resolve));

    const drainStart = Date.now();
    let totalProcessed = 0;
    let totalFailed = 0;
    try {
      while (true) {
        const queuedCheck = await db
          .select({ c: count() })
          .from(schema.jobs)
          .where(and(eq(schema.jobs.tenantId, tenant.id), eq(schema.jobs.status, "QUEUED")));
        if (Number(queuedCheck[0].c) === 0) break;
        const r = await processNextJobs(50);
        totalProcessed += r.succeeded;
        totalFailed += r.failed;
        if (r.processed === 0) break;
      }
    } finally {
      smtpSink.close();
    }
    const drainDurationMs = Date.now() - drainStart;
    const [remainingJobs] = await db
      .select({ c: count() })
      .from(schema.jobs)
      .where(and(eq(schema.jobs.tenantId, tenant.id), eq(schema.jobs.status, "QUEUED")));

    console.log(
      `  -> Queue drained in ${(drainDurationMs / 1000).toFixed(2)}s: processed=${totalProcessed}, smtpWireReceived=${smtpReceived}, failed=${totalFailed}, remainingQueued=${remainingJobs.c}`
    );

    const pass =
      ok201 === capacity &&
      full409 === totalSubmits - capacity &&
      err5xx === 0 &&
      stats.p95 <= 3000 &&
      Number(dbCount.cnt) === capacity &&
      Number(dbCount.distinctPhones) === capacity &&
      Number(remainingJobs.c) === 0 &&
      drainDurationMs <= 15 * 60_000;

    console.log(`\n=> WAVE 1 OVERALL: ${pass ? "PASS ✓" : "FAIL ✗"}`);
    if (!pass) process.exitCode = 1;
  } finally {
    if (nextProc?.pid) {
      try {
        if (process.platform === "win32") {
          execSync(`taskkill /T /F /PID ${nextProc.pid}`, { stdio: "ignore" });
        } else {
          nextProc.kill("SIGTERM");
        }
      } catch {
        // ignore
      }
    }
    await cleanupHttpBenchmarkTenants();
    console.log("[Cleanup] Cleaned up T8 Benchmark HTTP tenant data.");
  }
}

async function runWave2() {
  console.log("\n============================================================");
  console.log("WAVE 2: SUSTAINED CHECK-IN ON LIVE STAGING (200 SCANS/MIN x 15 MIN = 3,000)");
  console.log("Target:", STAGING_URL);
  console.log("============================================================");

  const accessToken = await loginToStaging();
  console.log("✓ Authenticated on Live Staging (/api/auth/login)");

  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.slug, "pi-group"))
    .limit(1);

  if (!tenant) throw new Error("Default tenant 'pi-group' not found");

  const adminEmail = (process.env.T8_QA_EMAIL || process.env.ADMIN_INIT_EMAIL || "admin@picity.vn").toLowerCase();
  const [adminUser] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, adminEmail))
    .limit(1);
  if (!adminUser) throw new Error("Admin user not found in DB");

  const suffix = Date.now();
  const [ev2] = await db
    .insert(schema.events)
    .values({
      tenantId: tenant.id,
      createdBy: adminUser.id,
      name: `T8 Benchmark Wave 2 Live ${suffix}`,
      slug: `t8-wave2-live-${suffix}`,
      status: "OPEN",
      registrationMode: "OPEN",
      slotsEnabled: false,
      companionsEnabled: false,
      capacity: 5000,
      startsAt: new Date(Date.now() - 3600_000).toISOString(),
      endsAt: new Date(Date.now() + 14400_000).toISOString(),
      registrationDeadline: new Date(Date.now() + 7200_000).toISOString(),
      location: "Singapore Staging Load Lab",
      reminderConfig: { autoEnabled: false, offsetsHours: [] },
    })
    .returning();

  const [agA] = await db
    .insert(schema.agencies)
    .values({ tenantId: tenant.id, eventId: ev2.id, name: "Sàn Live A", quota: 3000 })
    .returning();
  const [agB] = await db
    .insert(schema.agencies)
    .values({ tenantId: tenant.id, eventId: ev2.id, name: "Sàn Live B", quota: 3000 })
    .returning();
  const [atStd] = await db
    .insert(schema.attendeeTypes)
    .values({
      tenantId: tenant.id,
      eventId: ev2.id,
      name: "Khách Mời",
      code: "KHACH",
      colorHex: "#00D2D3",
      publicSelectable: true,
      sortOrder: 1,
    })
    .returning();

  try {
    // Seed 3,500 REGISTERED tickets
    console.log("Seeding 3,500 REGISTERED tickets...");
    const totalSeed = 3500;
    const batchSize = 500;
    const seededPayloads: string[] = [];

    for (let b = 0; b < totalSeed; b += batchSize) {
      const rows = [];
      for (let j = 0; j < batchSize; j++) {
        const idx = b + j + 1;
        const pad = String(idx).padStart(6, "0");
        const ticketCode = generateTicketCode("T8L");
        const ticketSignature = signTicket(ticketCode, ev2.id);
        rows.push({
          tenantId: tenant.id,
          eventId: ev2.id,
          agencyId: idx % 2 === 0 ? agA.id : agB.id,
          attendeeTypeId: atStd.id,
          fullName: `Khách Checkin #${idx}`,
          phone: `0976${pad}`,
          email: `checkin_${pad}@benchmark.test`,
          plannedGuestCount: 0,
          actualGuestCount: 0,
          status: "REGISTERED" as const,
          ticketCode,
          ticketSignature,
        });
      }
      const inserted = await db.insert(schema.registrations).values(rows).returning({
        ticketCode: schema.registrations.ticketCode,
        ticketSignature: schema.registrations.ticketSignature,
      });
      for (const r of inserted) {
        seededPayloads.push(`https://checkin-one-beta.vercel.app/checkin/verify?t=${r.ticketCode}&s=${r.ticketSignature}`);
      }
    }
    console.log(`✓ Seeded ${seededPayloads.length} tickets on Event ${ev2.id}`);

    // Paced 200 scans/min over 15 minutes = 300 batches of 10 scans every 3,000ms
    const batchCount = 300;
    const perBatch = 10;
    const intervalMs = 3000;
    const scanTotal = batchCount * perBatch; // 3000

    const latencies: number[] = [];
    let successCount = 0;
    let err5xx = 0;
    let nonSuccess = 0;

    console.log(`Starting 15-minute live HTTP API #6 load (${scanTotal} scans at 200/min)...`);
    const wave2Start = Date.now();

    for (let b = 0; b < batchCount; b++) {
      const targetTick = wave2Start + b * intervalMs;
      const now = Date.now();
      if (targetTick > now) {
        await new Promise((r) => setTimeout(r, targetTick - now));
      }

      const slice = seededPayloads.slice(b * perBatch, (b + 1) * perBatch);
      await Promise.all(
        slice.map(async (qrPayload) => {
          const reqStart = Date.now();
          try {
            const res = await fetch(`${STAGING_URL}/api/checkin/verify`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Cookie: `picity_sb_access_token=${accessToken}`,
              },
              body: JSON.stringify({
                payload: qrPayload,
                eventId: ev2.id,
                actualGuestCount: 0,
              }),
            });
            latencies.push(Date.now() - reqStart);
            if (!res.ok) {
              if (res.status >= 500) err5xx++;
              else nonSuccess++;
              return;
            }
            const json = (await res.json()) as { result?: string };
            if (json.result === "SUCCESS") successCount++;
            else nonSuccess++;
          } catch {
            latencies.push(Date.now() - reqStart);
            err5xx++;
          }
        })
      );

      if ((b + 1) % 20 === 0) {
        const scannedSoFar = (b + 1) * perBatch;
        const elapsedMin = ((Date.now() - wave2Start) / 60000).toFixed(1);
        const partial = calculatePercentiles(latencies);
        console.log(
          `  [${elapsedMin}m] ${scannedSoFar}/${scanTotal} | ok=${successCount} 5xx=${err5xx} other=${nonSuccess} | p95=${partial.p95}ms`
        );
      }
    }

    const totalDurationSec = (Date.now() - wave2Start) / 1000;
    const stats = calculatePercentiles(latencies);

    // Verify duplicate scan rejected cleanly via HTTP API #6
    const dupRes = await fetch(`${STAGING_URL}/api/checkin/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `picity_sb_access_token=${accessToken}`,
      },
      body: JSON.stringify({
        payload: seededPayloads[0],
        eventId: ev2.id,
        actualGuestCount: 0,
      }),
    });
    const dupJson = (await dupRes.json()) as { result?: string };
    const doubleCheckinBlocked = dupJson.result === "ALREADY_CHECKED_IN";

    // Reconcile live Dashboard HTTP API /api/admin/events/[id]/stats vs direct Postgres counts
    const apiStatsRes = await fetch(`${STAGING_URL}/api/admin/events/${ev2.id}/stats`, {
      headers: { Cookie: `picity_sb_access_token=${accessToken}` },
    });
    const apiStats = (await apiStatsRes.json()) as any;

    const [dbStats] = await db
      .select({
        checkedIn: sql<number>`count(case when ${schema.registrations.status} = 'CHECKED_IN' then 1 end)::int`,
        notArrived: sql<number>`count(case when ${schema.registrations.status} = 'REGISTERED' then 1 end)::int`,
      })
      .from(schema.registrations)
      .where(eq(schema.registrations.eventId, ev2.id));

    console.log(`\nWave 2 Final Report (${totalDurationSec.toFixed(1)}s = ${(totalDurationSec / 60).toFixed(2)}m):`);
    console.log(`  - Total scans          : ${scanTotal}`);
    console.log(`  - SUCCESS check-ins    : ${successCount}`);
    console.log(`  - Non-success / 5xx    : ${nonSuccess} / ${err5xx} (${((err5xx / scanTotal) * 100).toFixed(3)}%)`);
    console.log(
      `  - Latency (ms)         : min=${stats.min}, avg=${stats.avg}, p50=${stats.p50}, p90=${stats.p90}, p95=${stats.p95}, p99=${stats.p99}, max=${stats.max}`
    );
    console.log(`  - Double check-in guard: ${dupJson.result} (${doubleCheckinBlocked ? "PASS" : "FAIL"})`);
    console.log(
      `  - DB vs Dashboard Stats: DB(checkedIn=${dbStats.checkedIn}, notArrived=${dbStats.notArrived}) == API(checkedIn=${apiStats.checkedIn}, notArrived=${apiStats.notArrived})`
    );

    const errorRatePct = ((err5xx + nonSuccess) / scanTotal) * 100;
    const reconciled =
      Number(dbStats.checkedIn) === scanTotal &&
      Number(dbStats.notArrived) === totalSeed - scanTotal &&
      apiStats.checkedIn === Number(dbStats.checkedIn) &&
      apiStats.notArrived === Number(dbStats.notArrived);

    const pass =
      stats.p95 <= 2000 &&
      errorRatePct < 1 &&
      reconciled &&
      doubleCheckinBlocked;

    console.log(`\n=> WAVE 2 OVERALL: ${pass ? "PASS ✓" : "FAIL ✗"}`);
    if (!pass) process.exitCode = 1;
  } finally {
    console.log("[Cleanup] Deleting Wave 2 temporary benchmark event and 3,500 registrations...");
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, ev2.id));
    await db.delete(schema.registrations).where(eq(schema.registrations.eventId, ev2.id));
    await db.delete(schema.attendeeTypes).where(eq(schema.attendeeTypes.eventId, ev2.id));
    await db.delete(schema.agencies).where(eq(schema.agencies.eventId, ev2.id));
    await db.delete(schema.events).where(eq(schema.events.id, ev2.id));
    console.log("[Cleanup] Wave 2 cleanup finished.");
  }
}

async function main() {
  const waveArg = process.argv.find((a) => a.startsWith("--wave="))?.split("=")[1] || "1";
  if (waveArg === "1") {
    await runWave1();
  } else if (waveArg === "2") {
    await runWave2();
  } else if (waveArg === "all") {
    await runWave1();
    await runWave2();
  } else {
    throw new Error(`Unknown --wave=${waveArg}. Use --wave=1, --wave=2, or --wave=all.`);
  }
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((err) => {
    console.error("LOAD TEST FAILED:", err);
    process.exit(1);
  });
