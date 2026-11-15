"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { formatVietnamTime } from "@/lib/format/datetime";

interface LcdEventInfo {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  location: string;
  coverImageUrl?: string | null;
  welcomeDurationSeconds: number;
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

export default function LcdDisplayPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const eventId = params.eventId as string;

  const [token, setToken] = useState<string>("");
  const [tokenError, setTokenError] = useState(false);
  const [loading, setLoading] = useState(true);

  const [eventInfo, setEventInfo] = useState<LcdEventInfo | null>(null);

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
  const preloadedAvatarsRef = useRef<Set<string>>(new Set());
  const [avatarSrcState, setAvatarSrcState] = useState<{
    welcomeId: string;
    useFallback: boolean;
    failed: boolean;
  }>({ welcomeId: "", useFallback: false, failed: false });

  const preloadAvatar = useCallback((url?: string | null) => {
    if (!url || typeof window === "undefined") return;
    if (preloadedAvatarsRef.current.has(url)) return;
    preloadedAvatarsRef.current.add(url);
    if (preloadedAvatarsRef.current.size > 60) {
      const first = preloadedAvatarsRef.current.values().next().value;
      if (first) preloadedAvatarsRef.current.delete(first);
    }
    const img = new window.Image();
    img.src = url;
  }, []);

  const enqueueWelcome = useCallback(
    (item: LcdWelcomeItem) => {
      if (!item || !item.id) return;
      const key = `${item.id}:${item.checkedInAt || ""}`;
      if (seenWelcomeKeysRef.current.has(key)) return;
      seenWelcomeKeysRef.current.add(key);

      preloadAvatar(item.avatarSignedUrl || item.avatarUrl);

      setWelcomeQueue((prev) => {
        const next = [...prev, item];
        return next.slice(-3);
      });
    },
    [preloadAvatar]
  );

  // 1. Token Initialization & Persistence — requires explicit lcdConfig.token, never fallback to eventId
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
      setTokenError(true);
      setLoading(false);
    }
  }, [eventId, searchParams]);

  // 2. Fetch State via Polling / Hydration
  const fetchState = useCallback(
    async (authToken: string) => {
      try {
        const res = await fetch(
          `/api/lcd/${eventId}/state?token=${encodeURIComponent(authToken)}`
        );
        if (!res.ok) {
          if (res.status === 403) setTokenError(true);
          return;
        }
        const data = await res.json();
        setEventInfo(data.event);
        setTokenError(false);
        if (data.realtime?.url && data.realtime?.anonKey && data.realtime?.channel) {
          setRealtimeConfig((prev) =>
            prev?.channel === data.realtime.channel ? prev : data.realtime
          );
        }

        if (data.activeWelcome) {
          enqueueWelcome(data.activeWelcome);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setLoading(false);
      }
    },
    [eventId, enqueueWelcome]
  );

  // 3. Setup SSE Stream & Fallback Polling (<= 2s latency)
  useEffect(() => {
    if (!token) return;

    fetchState(token);

    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(
        `/api/lcd/${eventId}/stream?token=${encodeURIComponent(token)}`
      );

      eventSource.addEventListener("state", (e) => {
        try {
          const data = JSON.parse(e.data);
          setEventInfo(data.event);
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
    }, 1500);

    return () => {
      if (eventSource) eventSource.close();
      clearInterval(pollInterval);
    };
  }, [eventId, token, fetchState, enqueueWelcome]);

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

  // 4. Welcome Queue Processor
  useEffect(() => {
    if (!currentWelcome && welcomeQueue.length > 0) {
      const next = welcomeQueue[0];
      welcomeShownAtRef.current = Date.now();
      setAvatarSrcState({ welcomeId: next.id, useFallback: false, failed: false });
      setCurrentWelcome(next);
      setWelcomeQueue((prev) => prev.slice(1));

      const duration = (eventInfo?.welcomeDurationSeconds || 10) * 1000;
      if (welcomeTimerRef.current) clearTimeout(welcomeTimerRef.current);
      welcomeTimerRef.current = setTimeout(() => {
        setCurrentWelcome(null);
      }, duration);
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
      if (preemptTimerRef.current) {
        clearTimeout(preemptTimerRef.current);
        preemptTimerRef.current = null;
      }
    };
  }, [currentWelcome, welcomeQueue, eventInfo]);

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
      {/* Subtle radial navy-cyan backdrop */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 50% 35%, rgba(10, 41, 105, 0.75) 0%, rgba(6, 19, 45, 1) 75%)",
          pointerEvents: "none",
        }}
      />

      <main
        style={{
          position: "relative",
          zIndex: 10,
          width: "100%",
          maxWidth: "880px",
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        {currentWelcome ? (
          /* MÀN CHÀO KHÁCH CHECK-IN: Chỉ giữ đúng 7 phần tử theo thiết kế tối giản */
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              width: "100%",
            }}
          >
            {/* 1. Ảnh đại diện lớn ở giữa (196px thuộc khoảng 168–216px, viền trắng 6px + vòng cyan #00D2D3) */}
            <div
              style={{
                width: "196px",
                height: "196px",
                borderRadius: "50%",
                border: "6px solid #FFFFFF",
                boxShadow: "0 0 0 4px #00D2D3, 0 12px 44px rgba(0, 210, 211, 0.45)",
                overflow: "hidden",
                backgroundColor: "#0A2969",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                marginBottom: "24px",
                flexShrink: 0,
              }}
            >
              {(() => {
                const isSameWelcome = avatarSrcState.welcomeId === currentWelcome.id;
                const useFallback = isSameWelcome && avatarSrcState.useFallback;
                const failed = isSameWelcome && avatarSrcState.failed;
                const activeSrc = useFallback
                  ? currentWelcome.avatarUrl
                  : currentWelcome.avatarSignedUrl || currentWelcome.avatarUrl;

                if (activeSrc && !failed) {
                  return (
                    <img
                      key={`${currentWelcome.id}:${useFallback ? "proxy" : "signed"}`}
                      src={activeSrc}
                      alt={currentWelcome.fullName}
                      width={184}
                      height={184}
                      onError={() => {
                        if (
                          !useFallback &&
                          currentWelcome.avatarSignedUrl &&
                          currentWelcome.avatarUrl &&
                          currentWelcome.avatarSignedUrl !== currentWelcome.avatarUrl
                        ) {
                          setAvatarSrcState({
                            welcomeId: currentWelcome.id,
                            useFallback: true,
                            failed: false,
                          });
                        } else {
                          setAvatarSrcState({
                            welcomeId: currentWelcome.id,
                            useFallback,
                            failed: true,
                          });
                        }
                      }}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        backgroundColor: "#0A2969",
                      }}
                    />
                  );
                }

                return (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      backgroundColor: "#0A2969",
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "center",
                      fontSize: "64px",
                      fontWeight: 900,
                      color: "#00D2D3",
                      letterSpacing: "2px",
                    }}
                  >
                    {getInitials(currentWelcome.fullName)}
                  </div>
                );
              })()}
            </div>

            {/* 2. Tiêu đề "Trân trọng chào mừng" */}
            <div
              style={{
                fontSize: "clamp(16px, 2.2vw, 22px)",
                color: "#00D2D3",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "3px",
                marginBottom: "8px",
              }}
            >
              Trân trọng chào mừng
            </div>

            {/* 3. Tên lớn */}
            <h2
              style={{
                fontSize: "clamp(32px, 5.2vw, 56px)",
                fontWeight: 900,
                margin: "0 0 10px 0",
                color: "#FFFFFF",
                lineHeight: 1.15,
                textShadow: "0 4px 20px rgba(0,0,0,0.45)",
              }}
            >
              {currentWelcome.fullName}
            </h2>

            {/* 4. Sàn */}
            <div
              style={{
                fontSize: "clamp(18px, 2.5vw, 26px)",
                fontWeight: 600,
                color: "#E2E8F0",
                marginBottom: "18px",
              }}
            >
              {currentWelcome.agencyName}
            </div>

            {/* 5. Loại khách (nhãn + màu) */}
            <div style={{ marginBottom: "22px" }}>
              <span
                style={{
                  display: "inline-block",
                  padding: "8px 26px",
                  borderRadius: "999px",
                  fontSize: "clamp(15px, 1.8vw, 19px)",
                  fontWeight: 800,
                  backgroundColor: currentWelcome.attendeeTypeColorHex || "#00D2D3",
                  color: "#FFFFFF",
                  letterSpacing: "1px",
                  textTransform: "uppercase",
                  boxShadow: "0 6px 18px rgba(0,0,0,0.35)",
                }}
              >
                {currentWelcome.attendeeTypeName}
              </span>
            </div>

            {/* 6 & 7. Giờ check-in + Mã vé */}
            <div
              style={{
                display: "inline-flex",
                flexWrap: "wrap",
                justifyContent: "center",
                alignItems: "center",
                gap: "16px",
                padding: "8px 20px",
                borderRadius: "999px",
                backgroundColor: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                fontSize: "15px",
                fontWeight: 600,
                color: "#CBD5E1",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <span>Giờ check-in: {formatVietnamTime(currentWelcome.checkedInAt)}</span>
              <span style={{ opacity: 0.4 }}>•</span>
              <span>Mã vé: {formatShortTicketCode(currentWelcome)}</span>
            </div>
          </div>
        ) : (
          /* MÀN CHỜ TỐI GIẢN (khi chưa có khách quét) */
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
            }}
          >
            <div
              style={{
                width: "184px",
                height: "184px",
                borderRadius: "50%",
                border: "6px solid #FFFFFF",
                boxShadow: "0 0 0 4px #00D2D3, 0 12px 40px rgba(0, 210, 211, 0.3)",
                backgroundColor: "#0A2969",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                fontSize: "52px",
                fontWeight: 900,
                color: "#00D2D3",
                letterSpacing: "2px",
                marginBottom: "28px",
              }}
            >
              P
            </div>

            <div
              style={{
                fontSize: "clamp(16px, 2.2vw, 22px)",
                color: "#00D2D3",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "3px",
                marginBottom: "10px",
              }}
            >
              Trân trọng chào mừng
            </div>

            <h1
              style={{
                fontSize: "clamp(26px, 4.2vw, 44px)",
                fontWeight: 900,
                margin: 0,
                color: "#FFFFFF",
                lineHeight: 1.2,
                maxWidth: "760px",
              }}
            >
              {eventInfo?.name}
            </h1>
          </div>
        )}
      </main>
    </div>
  );
}
