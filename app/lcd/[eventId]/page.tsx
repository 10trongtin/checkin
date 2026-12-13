"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { formatVietnamCompactDateTime, formatVietnamTime } from "@/lib/format/datetime";

interface LcdEventInfo {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  location: string;
  coverImageUrl?: string | null;
  welcomeDurationSeconds: number;
  standbyMessage?: string;
  showStandbyStats?: boolean;
  showRecentCheckins?: boolean;
}

interface LcdStatsInfo {
  registered: number;
  checkedIn: number;
  checkedInPeople: number;
}

interface LcdRecentCheckinItem {
  id: string;
  fullName: string;
  agencyName: string;
  attendeeTypeName: string;
  attendeeTypeColorHex: string;
  avatarUrl: string | null;
  avatarSignedUrl?: string | null;
  checkedInAt: string;
}

interface LcdWelcomeItem {
  id: string;
  ticketCode?: string | null;
  fullName: string;
  agencyName: string;
  attendeeTypeName: string;
  attendeeTypeColorHex: string;
  avatarUrl: string | null;
  avatarSignedUrl?: string | null;
  checkedInAt: string;
  checkedInPartySize: number;
  timestamp: number;
}

/**
 * Validates that an image URL uses an allowed proxy endpoint or HTTPS Storage URL.
 * Legacy fallback records using inline data:image/... continue returning null so LCD
 * displays clean initials rather than bloated base64 payloads (see DECISIONS-LOG.md §14).
 */
function resolveSafeImageUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith("/api/public/uploads/avatar") ||
    trimmed.startsWith("/api/uploads/avatar") ||
    trimmed.startsWith("https://")
  ) {
    return trimmed;
  }
  return null;
}

/**
 * Resolves avatar image for LCD welcome display:
 * prioritizes short-lived Supabase Storage signed URL (`avatarSignedUrl`),
 * then valid app Storage proxy URL (`avatarUrl`).
 */
function resolveLcdAvatarUrl(
  item?: Pick<LcdWelcomeItem, "avatarUrl" | "avatarSignedUrl"> | null
): string | null {
  if (!item) return null;
  const signed = resolveSafeImageUrl(item.avatarSignedUrl);
  if (signed) return signed;
  return resolveSafeImageUrl(item.avatarUrl);
}

function resolveSafeCoverUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if ((trimmed.startsWith("/") && !trimmed.startsWith("//")) || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return null;
}

function formatLiveClockVietnam(nowMs: number): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(nowMs));
  } catch {
    const d = new Date(nowMs);
    return d.toTimeString().slice(0, 8);
  }
}

export default function LcdDisplayPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const eventId = params.eventId as string;

  const [token, setToken] = useState<string>("");
  const [authInitialized, setAuthInitialized] = useState(false);
  const [tokenError, setTokenError] = useState(false);
  const [loading, setLoading] = useState(true);

  const [eventInfo, setEventInfo] = useState<LcdEventInfo | null>(null);
  const [poweredBy, setPoweredBy] = useState<{ visible: boolean; text: string } | null>(null);
  const [lcdStats, setLcdStats] = useState<LcdStatsInfo | null>(null);
  const [recentCheckins, setRecentCheckins] = useState<LcdRecentCheckinItem[]>([]);
  const [clockText, setClockText] = useState<string>(() => formatLiveClockVietnam(Date.now()));

  // Welcome queue & Realtime config
  const [welcomeQueue, setWelcomeQueue] = useState<LcdWelcomeItem[]>([]);
  const [currentWelcome, setCurrentWelcome] = useState<LcdWelcomeItem | null>(null);
  const [realtimeConfig, setRealtimeConfig] = useState<{
    url: string;
    anonKey: string;
    channel: string;
  } | null>(null);

  const welcomeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const preemptTimerRef = useRef<NodeJS.Timeout | null>(null);
  const welcomeShownAtRef = useRef<number>(0);
  const seenWelcomeKeysRef = useRef<Set<string>>(new Set());
  const preloadedAvatarsRef = useRef<Map<string, Promise<void>>>(new Map());
  const [avatarFailedId, setAvatarFailedId] = useState<string>("");
  const [failedCoverUrl, setFailedCoverUrl] = useState<string>("");

  // Live clock for idle screen
  useEffect(() => {
    setClockText(formatLiveClockVietnam(Date.now()));
    const timer = setInterval(() => {
      setClockText(formatLiveClockVietnam(Date.now()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Preload high-res Storage avatar immediately upon broadcast so photo & text appear simultaneously
  const preloadAvatar = useCallback(
    (itemOrUrl?: Pick<LcdWelcomeItem, "avatarUrl" | "avatarSignedUrl"> | string | null): Promise<void> => {
      const url =
        typeof itemOrUrl === "string"
          ? resolveSafeImageUrl(itemOrUrl)
          : resolveLcdAvatarUrl(itemOrUrl);
      if (!url || typeof window === "undefined") return Promise.resolve();

    const existing = preloadedAvatarsRef.current.get(url);
    if (existing) return existing;

    if (preloadedAvatarsRef.current.size > 60) {
      const oldestKey = preloadedAvatarsRef.current.keys().next().value;
      if (oldestKey) preloadedAvatarsRef.current.delete(oldestKey);
    }

    const promise = new Promise<void>((resolve) => {
      const timeout = window.setTimeout(() => resolve(), 380);
      const done = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      const img = new window.Image();
      img.decoding = "sync";
      img.onload = () => {
        if (typeof img.decode === "function") {
          img.decode().then(done).catch(done);
        } else {
          done();
        }
      };
      img.onerror = done;
      img.src = url;
    });

    preloadedAvatarsRef.current.set(url, promise);
    return promise;
  }, []);

  const enqueueWelcome = useCallback(
    (item: LcdWelcomeItem) => {
      if (!item || !item.id) return;
      const key = `${item.id}:${item.checkedInAt || ""}`;
      if (seenWelcomeKeysRef.current.has(key)) return;
      seenWelcomeKeysRef.current.add(key);

      // Start preloading avatar immediately upon receiving check-in event
      void preloadAvatar(item);

      setWelcomeQueue((prev) => {
        const next = [...prev, item];
        return next.slice(-3);
      });
    },
    [preloadAvatar]
  );

  // 1. Token Initialization & Persistence (supports explicit ?token= OR HttpOnly preview session cookie)
  useEffect(() => {
    let activeToken = searchParams.get("token")?.trim() || null;
    if (!activeToken && typeof window !== "undefined") {
      activeToken = sessionStorage.getItem(`lcd_token_${eventId}`)?.trim() || null;
    }
    if (activeToken) {
      setToken(activeToken);
      setTokenError(false);
      sessionStorage.setItem(`lcd_token_${eventId}`, activeToken);
    } else {
      setToken("");
    }
    setAuthInitialized(true);
  }, [eventId, searchParams]);

  // 2. Fetch State via Polling / Hydration
  const fetchState = useCallback(
    async (authToken: string) => {
      try {
        const query = authToken ? `?token=${encodeURIComponent(authToken)}` : "";
        const res = await fetch(`/api/lcd/${eventId}/state${query}`);
        if (!res.ok) {
          if (res.status === 403) setTokenError(true);
          return;
        }
        const data = await res.json();
        setEventInfo(data.event);
        if (data.poweredBy && typeof data.poweredBy.text === "string") {
          setPoweredBy({
            visible: Boolean(data.poweredBy.visible),
            text: data.poweredBy.text,
          });
        }
        if (data.stats) setLcdStats(data.stats);
        if (Array.isArray(data.recentCheckins)) {
          setRecentCheckins(data.recentCheckins);
          for (const rc of data.recentCheckins) {
            if (rc) void preloadAvatar(rc);
          }
        }
        setTokenError(false);

        if (data.activeWelcome) {
          enqueueWelcome(data.activeWelcome);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setLoading(false);
      }
    },
    [eventId, enqueueWelcome, preloadAvatar]
  );

  // 3. Setup SSE Stream & Fallback Polling (<= 2s latency)
  useEffect(() => {
    if (!authInitialized) return;

    fetchState(token);

    let eventSource: EventSource | null = null;
    try {
      const streamQuery = token ? `?token=${encodeURIComponent(token)}` : "";
      eventSource = new EventSource(`/api/lcd/${eventId}/stream${streamQuery}`);

      eventSource.addEventListener("state", (e) => {
        try {
          const data = JSON.parse(e.data);
          setEventInfo(data.event);
          if (data.stats) setLcdStats(data.stats);
          if (Array.isArray(data.recentCheckins)) setRecentCheckins(data.recentCheckins);
          setTokenError(false);
          setLoading(false);
          if (data.realtime?.url && data.realtime?.anonKey && data.realtime?.channel) {
            setRealtimeConfig((prev) =>
              prev?.channel === data.realtime.channel ? prev : data.realtime
            );
          }
          if (data.activeWelcome) {
            enqueueWelcome(data.activeWelcome);
          }
        } catch {
          // Parse error
        }
      });

      eventSource.addEventListener("welcome", (e) => {
        try {
          const item: LcdWelcomeItem = JSON.parse(e.data);
          enqueueWelcome(item);
        } catch {
          // Parse error
        }
      });

      eventSource.onerror = () => {
        // SSE error, Supabase Realtime & polling continue seamlessly
      };
    } catch {
      // EventSource not supported
    }

    const pollInterval = setInterval(() => {
      fetchState(token);
    }, 1200);

    return () => {
      if (eventSource) eventSource.close();
      clearInterval(pollInterval);
    };
  }, [eventId, token, authInitialized, fetchState, enqueueWelcome]);

  // 3b. Supabase Realtime Broadcast subscription for cross-instance LCD welcome
  useEffect(() => {
    if (!realtimeConfig || tokenError) return;
    const supabase = createClient(realtimeConfig.url, realtimeConfig.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const channel = supabase
      .channel(realtimeConfig.channel)
      .on("broadcast", { event: "welcome" }, (msg) => {
        if (msg?.payload) {
          enqueueWelcome(msg.payload as LcdWelcomeItem);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [realtimeConfig, tokenError, enqueueWelcome]);

  // 4. Welcome Queue Processor — awaits preloaded avatar before displaying so photo never lags behind text
  useEffect(() => {
    let cancelled = false;

    if (!currentWelcome && welcomeQueue.length > 0) {
      const next = welcomeQueue[0];
      void preloadAvatar(next).then(() => {
        if (cancelled) return;
        welcomeShownAtRef.current = Date.now();
        setAvatarFailedId("");
        setCurrentWelcome(next);
        setWelcomeQueue((prev) => prev.slice(1));

        const duration = (eventInfo?.welcomeDurationSeconds || 10) * 1000;
        if (welcomeTimerRef.current) clearTimeout(welcomeTimerRef.current);
        welcomeTimerRef.current = setTimeout(() => {
          setCurrentWelcome(null);
        }, duration);
      });
    } else if (currentWelcome && welcomeQueue.length > 0) {
      const MIN_QUEUED_DISPLAY_MS = 1200;
      const elapsed = Date.now() - welcomeShownAtRef.current;
      const waitMs = Math.max(0, MIN_QUEUED_DISPLAY_MS - elapsed);

      if (preemptTimerRef.current) clearTimeout(preemptTimerRef.current);
      preemptTimerRef.current = setTimeout(() => {
        if (welcomeTimerRef.current) clearTimeout(welcomeTimerRef.current);
        setCurrentWelcome(null);
      }, waitMs);
    }

    return () => {
      cancelled = true;
      if (preemptTimerRef.current) {
        clearTimeout(preemptTimerRef.current);
        preemptTimerRef.current = null;
      }
    };
  }, [currentWelcome, welcomeQueue, eventInfo, preloadAvatar]);

  // Helper for initials when photo consent is not granted
  const getInitials = (name: string) => {
    if (!name) return "P";
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  };

  // Format short ticket code for LCD display
  const formatShortTicketCode = (item: LcdWelcomeItem) => {
    const raw = (item.ticketCode || item.id || "").replace(/-/g, "").toUpperCase();
    return `••••${raw.slice(-4)}`;
  };

  // Invalid or missing token screen
  if (tokenError) {
    return (
      <div
        style={{
          height: "100vh",
          backgroundColor: "#000",
          color: "#fff",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
          padding: "24px",
          textAlign: "center",
        }}
      >
        <h1
          style={{
            fontSize: "28px",
            fontWeight: "bold",
            color: "#EF4444",
            marginBottom: "8px",
          }}
        >
          Sai token hiển thị
        </h1>
        <p style={{ color: "#94A3B8", fontSize: "16px" }}>
          Vui lòng mở màn hình chào bằng đúng liên kết có mã hiển thị hợp lệ.
        </p>
      </div>
    );
  }

  if (loading && !eventInfo) {
    return (
      <div
        style={{
          height: "100vh",
          backgroundColor: "#06132D",
          color: "#00D2D3",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
          fontSize: "22px",
          fontWeight: "bold",
        }}
      >
        Đang kết nối màn hình chào…
      </div>
    );
  }

  const lcdAvatarSrc = resolveLcdAvatarUrl(currentWelcome);
  const showRealAvatar =
    Boolean(currentWelcome && lcdAvatarSrc) && avatarFailedId !== currentWelcome?.id;
  const coverImageSrc = resolveSafeCoverUrl(eventInfo?.coverImageUrl);
  const showCoverImage = Boolean(coverImageSrc) && failedCoverUrl !== coverImageSrc;

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        backgroundColor: "#06132D",
        color: "#FFFFFF",
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
        position: "relative",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <style>{`
        .lcd-avatar-centerpiece {
          --lcd-avatar-size: clamp(45vh, 50vh, 60vh);
          width: var(--lcd-avatar-size);
          height: var(--lcd-avatar-size);
          position: relative;
          display: flex;
          justify-content: center;
          align-items: center;
          flex-shrink: 0;
        }
        @media (orientation: portrait) {
          .lcd-avatar-centerpiece {
            --lcd-avatar-size: 50vw;
          }
        }
      `}</style>

      {/* Deep navy radial ambient lighting */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 50% 42%, rgba(10, 41, 105, 0.82) 0%, rgba(6, 19, 45, 0.98) 68%, #030917 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Small discreet corner logo */}
      <div
        style={{
          position: "fixed",
          top: "18px",
          left: "22px",
          zIndex: 20,
          fontSize: "12px",
          fontWeight: 800,
          letterSpacing: "2px",
          color: "rgba(0, 210, 211, 0.8)",
          padding: "4px 10px",
          border: "1px solid rgba(0, 210, 211, 0.3)",
          borderRadius: "6px",
          backgroundColor: "rgba(6, 19, 45, 0.65)",
          pointerEvents: "none",
        }}
      >
        HỆ THỐNG
      </div>

      <main
        style={{
          position: "relative",
          zIndex: 10,
          width: "100%",
          height: "100%",
          padding: "2vh 24px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        {currentWelcome ? (
          /* MÀN CHÀO KHÁCH CHECK-IN: Ảnh đại diện là tâm điểm lớn (50vh ngang / 50vw dọc) */
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              width: "100%",
              maxWidth: "1200px",
            }}
          >
            {/* 1. TÂM ĐIỆN ẢNH ĐẠI DIỆN (50vh trên màn ngang [45vh..60vh], 50vw trên màn dọc) */}
            <div
              data-testid="lcd-avatar-centerpiece"
              className="lcd-avatar-centerpiece"
              style={{ marginBottom: "2.8vh", zIndex: 2 }}
            >
              {/* Nền sau ảnh làm mờ/tối nhẹ để tách nổi bật ảnh khỏi nền */}
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: "-10%",
                  borderRadius: "50%",
                  background:
                    "radial-gradient(circle, rgba(2, 6, 23, 0.9) 0%, rgba(4, 12, 32, 0.72) 58%, rgba(6, 19, 45, 0) 76%)",
                  filter: "blur(12px)",
                  pointerEvents: "none",
                  zIndex: 0,
                }}
              />

              {/* Khung tròn viền trắng dày 8px + vòng cyan #00D2D3 ngoài cùng + bóng đổ mạnh */}
              <div
                data-testid="lcd-avatar-frame"
                style={{
                  position: "relative",
                  zIndex: 1,
                  width: "100%",
                  height: "100%",
                  borderRadius: "50%",
                  border: "8px solid #FFFFFF",
                  boxShadow:
                    "0 0 0 6px #00D2D3, 0 28px 80px rgba(0, 0, 0, 0.88), 0 0 72px rgba(0, 210, 211, 0.58)",
                  overflow: "hidden",
                  backgroundColor: "#0A2969",
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                {showRealAvatar && lcdAvatarSrc ? (
                  <img
                    key={currentWelcome.id}
                    src={lcdAvatarSrc}
                    alt={currentWelcome.fullName}
                    decoding="sync"
                    fetchPriority="high"
                    onError={() => setAvatarFailedId(currentWelcome.id)}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      objectPosition: "center",
                      display: "block",
                      backgroundColor: "#0A2969",
                    }}
                  />
                ) : (
                  <div
                    data-testid="lcd-avatar-initials"
                    style={{
                      width: "100%",
                      height: "100%",
                      backgroundColor: "#0A2969",
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "center",
                      fontSize: "calc(var(--lcd-avatar-size) * 0.34)",
                      fontWeight: 900,
                      color: "#00D2D3",
                      letterSpacing: "2px",
                      lineHeight: 1,
                    }}
                  >
                    {getInitials(currentWelcome.fullName)}
                  </div>
                )}
              </div>

              {/* Huy hiệu ✓ xác nhận check-in ở góc dưới phải của ảnh */}
              <div
                data-testid="lcd-checkin-badge"
                aria-label="Đã xác nhận check-in"
                style={{
                  position: "absolute",
                  bottom: "3%",
                  right: "3%",
                  zIndex: 3,
                  width: "calc(var(--lcd-avatar-size) * 0.17)",
                  height: "calc(var(--lcd-avatar-size) * 0.17)",
                  minWidth: "38px",
                  minHeight: "38px",
                  maxWidth: "96px",
                  maxHeight: "96px",
                  borderRadius: "50%",
                  backgroundColor: "#00D2D3",
                  color: "#06132D",
                  border: "4px solid #FFFFFF",
                  boxShadow: "0 10px 28px rgba(0, 0, 0, 0.65)",
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  fontSize: "calc(var(--lcd-avatar-size) * 0.095)",
                  fontWeight: 900,
                  lineHeight: 1,
                }}
              >
                ✓
              </div>
            </div>

            {/* 2. "Trân trọng chào mừng" (nhỏ hơn tên) */}
            <div
              style={{
                position: "relative",
                zIndex: 5,
                fontSize: "clamp(14px, 1.9vh, 21px)",
                color: "#00D2D3",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "3.5px",
                marginBottom: "0.6vh",
                textShadow: "0 2px 12px rgba(0, 0, 0, 0.8)",
              }}
            >
              Trân trọng chào mừng
            </div>

            {/* 3. Tên khách chữ rất lớn */}
            <h2
              style={{
                fontSize: "clamp(28px, 5.5vh, 62px)",
                fontWeight: 900,
                margin: "0 0 1.2vh 0",
                color: "#FFFFFF",
                lineHeight: 1.12,
                textShadow: "0 6px 24px rgba(0,0,0,0.65)",
              }}
            >
              {currentWelcome.fullName}
            </h2>

            {/* 4. Sàn + Loại khách (nhãn + màu) */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                alignItems: "center",
                gap: "12px",
                marginBottom: "1.2vh",
              }}
            >
              <span
                style={{
                  fontSize: "clamp(16px, 2.3vh, 25px)",
                  fontWeight: 700,
                  color: "#F1F5F9",
                }}
              >
                {currentWelcome.agencyName}
              </span>

              <span
                style={{
                  display: "inline-block",
                  padding: "6px 20px",
                  borderRadius: "999px",
                  fontSize: "clamp(13px, 1.8vh, 18px)",
                  fontWeight: 800,
                  backgroundColor: currentWelcome.attendeeTypeColorHex || "#00D2D3",
                  color: "#FFFFFF",
                  letterSpacing: "1px",
                  textTransform: "uppercase",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.4)",
                }}
              >
                {currentWelcome.attendeeTypeName}
              </span>
            </div>

            {/* 5. Giờ check-in + Mã vé (nhỏ) */}
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "12px",
                fontSize: "clamp(12px, 1.45vh, 15px)",
                fontWeight: 600,
                color: "#94A3B8",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <span>Giờ check-in: {formatVietnamTime(currentWelcome.checkedInAt)}</span>
              <span style={{ opacity: 0.45 }}>•</span>
              <span>Mã vé: {formatShortTicketCode(currentWelcome)}</span>
            </div>
          </div>
        ) : (
          /* MÀN HÌNH CHỜ (chưa có khách): Chỉ hiện tên sự kiện + đồng hồ, KHÔNG hiện khung ảnh trống */
          <div
            data-testid="lcd-idle-screen"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              maxWidth: "960px",
              padding: "0 20px",
            }}
          >
            <div
              data-testid="lcd-idle-clock"
              style={{
                fontSize: "clamp(44px, 9vh, 96px)",
                fontWeight: 900,
                color: "#00D2D3",
                letterSpacing: "4px",
                fontVariantNumeric: "tabular-nums",
                lineHeight: 1.05,
                marginBottom: "2.4vh",
                textShadow: "0 8px 32px rgba(0, 210, 211, 0.3)",
              }}
            >
              {clockText}
            </div>

            {showCoverImage && coverImageSrc ? (
              <div
                style={{
                  marginBottom: "2.4vh",
                  maxWidth: "min(68vw, 560px)",
                  maxHeight: "30vh",
                  borderRadius: "20px",
                  overflow: "hidden",
                  border: "2px solid rgba(0, 210, 211, 0.38)",
                  boxShadow: "0 20px 56px rgba(0, 0, 0, 0.6)",
                  backgroundColor: "#0A2969",
                }}
              >
                <img
                  key={coverImageSrc}
                  data-testid="lcd-cover-image"
                  src={coverImageSrc}
                  alt={eventInfo?.name || "Ảnh bìa sự kiện"}
                  onError={() => setFailedCoverUrl(coverImageSrc)}
                  style={{
                    width: "100%",
                    height: "100%",
                    maxHeight: "30vh",
                    objectFit: "cover",
                    display: "block",
                  }}
                />
              </div>
            ) : null}

            <h1
              style={{
                fontSize: "clamp(24px, 4vh, 44px)",
                fontWeight: 900,
                margin: 0,
                color: "#FFFFFF",
                lineHeight: 1.2,
              }}
            >
              {eventInfo?.name}
            </h1>

            {eventInfo && (eventInfo.startsAt || eventInfo.location) && (
              <div
                data-testid="lcd-idle-meta"
                style={{
                  marginTop: "1.4vh",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: "12px",
                  fontSize: "clamp(13px, 1.75vh, 18px)",
                  color: "#CBD5E1",
                  fontWeight: 600,
                }}
              >
                {eventInfo.startsAt && (
                  <span>
                    🕒 {formatVietnamCompactDateTime(eventInfo.startsAt)}
                    {eventInfo.endsAt ? ` – ${formatVietnamTime(eventInfo.endsAt)}` : ""}
                  </span>
                )}
                {eventInfo.location && <span>📍 {eventInfo.location}</span>}
              </div>
            )}

            {eventInfo?.standbyMessage && (
              <p
                data-testid="lcd-standby-message"
                style={{
                  marginTop: "1.6vh",
                  marginBottom: 0,
                  fontSize: "clamp(16px, 2.2vh, 24px)",
                  fontWeight: 700,
                  color: "#00D2D3",
                  letterSpacing: "0.4px",
                }}
              >
                {eventInfo.standbyMessage}
              </p>
            )}

            {eventInfo?.showStandbyStats !== false && lcdStats && (
              <div
                data-testid="lcd-standby-stats"
                style={{
                  marginTop: "2.4vh",
                  display: "inline-flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "18px",
                  padding: "10px 24px",
                  borderRadius: "999px",
                  backgroundColor: "rgba(10, 41, 105, 0.72)",
                  border: "1px solid rgba(0, 210, 211, 0.35)",
                  fontSize: "clamp(13px, 1.8vh, 18px)",
                  fontWeight: 600,
                  color: "#E2E8F0",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                <span>
                  Đã đăng ký: <strong style={{ color: "#FFFFFF" }}>{lcdStats.registered}</strong>
                </span>
                <span style={{ opacity: 0.4 }}>•</span>
                <span>
                  Đã check-in:{" "}
                  <strong style={{ color: "#00D2D3" }}>
                    {lcdStats.checkedIn}
                    {lcdStats.checkedInPeople > lcdStats.checkedIn
                      ? ` (${lcdStats.checkedInPeople} người)`
                      : ""}
                  </strong>
                </span>
              </div>
            )}

            {eventInfo?.showRecentCheckins !== false && recentCheckins.length > 0 && (
              <div
                data-testid="lcd-recent-checkins"
                style={{
                  marginTop: "2.4vh",
                  width: "100%",
                  maxWidth: "820px",
                }}
              >
                <div
                  style={{
                    fontSize: "11px",
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: "1.6px",
                    color: "#94A3B8",
                    marginBottom: "1vh",
                  }}
                >
                  Khách mời vừa check-in
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: "10px",
                  }}
                >
                  {recentCheckins.slice(0, 5).map((rc) => {
                    const rcAvatar = resolveLcdAvatarUrl(rc);
                    return (
                      <div
                        key={rc.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
                          padding: "8px 14px",
                          borderRadius: "14px",
                          backgroundColor: "rgba(15, 23, 42, 0.72)",
                          border: "1px solid rgba(255, 255, 255, 0.14)",
                          textAlign: "left",
                          minWidth: "180px",
                          maxWidth: "250px",
                        }}
                      >
                        <div
                          style={{
                            width: "36px",
                            height: "36px",
                            borderRadius: "50%",
                            overflow: "hidden",
                            backgroundColor: "#0A2969",
                            border: "2px solid #00D2D3",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                            fontSize: "12px",
                            fontWeight: 800,
                            color: "#00D2D3",
                          }}
                        >
                          {rcAvatar ? (
                            <img
                              src={rcAvatar}
                              alt={rc.fullName}
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            />
                          ) : (
                            getInitials(rc.fullName)
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: "13px",
                              fontWeight: 700,
                              color: "#FFFFFF",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {rc.fullName}
                          </div>
                          <div
                            style={{
                              fontSize: "11px",
                              color: "#94A3B8",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {rc.agencyName} • {formatVietnamTime(rc.checkedInAt)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
        {poweredBy?.visible && poweredBy.text && (
          <footer
            data-testid="lcd-powered-by"
            style={{
              marginTop: "auto",
              paddingTop: "10px",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontSize: "12px",
                fontWeight: 600,
                color: "rgba(226, 232, 240, 0.85)",
                background: "rgba(15, 23, 42, 0.45)",
                border: "1px solid rgba(255, 255, 255, 0.16)",
                borderRadius: "9999px",
                padding: "4px 12px",
                letterSpacing: "0.02em",
              }}
            >
              {poweredBy.text}
            </span>
          </footer>
        )}
      </main>
    </div>
  );
}
