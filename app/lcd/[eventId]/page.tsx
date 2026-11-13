"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

interface LcdEventInfo {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  location: string;
  coverImageUrl?: string | null;
  welcomeDurationSeconds: number;
}

interface LcdStats {
  registered: number;
  checkedIn: number;
  checkedInPeople: number;
}

interface LcdRecentCheckin {
  id: string;
  fullName: string;
  agencyName: string;
  attendeeTypeName: string;
  attendeeTypeColorHex: string;
  avatarUrl: string | null;
  checkedInAt: string;
}

interface LcdWelcomeItem {
  id: string;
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
  const [stats, setStats] = useState<LcdStats>({ registered: 0, checkedIn: 0, checkedInPeople: 0 });
  const [recentCheckins, setRecentCheckins] = useState<LcdRecentCheckin[]>([]);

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

  const enqueueWelcome = useCallback((item: LcdWelcomeItem, incrementStats = true) => {
    if (!item || !item.id) return;
    const key = `${item.id}:${item.checkedInAt || ""}`;
    if (seenWelcomeKeysRef.current.has(key)) return;
    seenWelcomeKeysRef.current.add(key);

    // Preload consented avatar immediately upon receiving event before render transition
    preloadAvatar(item.avatarSignedUrl || item.avatarUrl);

    setWelcomeQueue((prev) => {
      const next = [...prev, item];
      return next.slice(-3);
    });

    if (incrementStats) {
      setStats((prev) => ({
        ...prev,
        checkedIn: prev.checkedIn + 1,
        checkedInPeople: prev.checkedInPeople + (item.checkedInPartySize || 1),
      }));
    }
  }, [preloadAvatar]);

  // 1. Token Initialization & Persistence (§10.2) — requires explicit lcdConfig.token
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
  const fetchState = useCallback(async (authToken: string) => {
    try {
      const res = await fetch(`/api/lcd/${eventId}/state?token=${encodeURIComponent(authToken)}`);
      if (!res.ok) {
        if (res.status === 403) setTokenError(true);
        return;
      }
      const data = await res.json();
      setEventInfo(data.event);
      setStats(data.stats);
      setRecentCheckins(data.recentCheckins || []);
      setTokenError(false);
      if (data.realtime?.url && data.realtime?.anonKey && data.realtime?.channel) {
        setRealtimeConfig((prev) =>
          prev?.channel === data.realtime.channel ? prev : data.realtime
        );
      }

      if (data.activeWelcome) {
        enqueueWelcome(data.activeWelcome, false);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [eventId, enqueueWelcome]);

  // 3. Setup SSE Stream & Fallback Polling (§10.2)
  useEffect(() => {
    if (!token) return;

    fetchState(token);

    // Setup Server-Sent Events (SSE)
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(`/api/lcd/${eventId}/stream?token=${encodeURIComponent(token)}`);

      eventSource.addEventListener("state", (e) => {
        try {
          const data = JSON.parse(e.data);
          setEventInfo(data.event);
          setStats(data.stats);
          setRecentCheckins(data.recentCheckins || []);
          setTokenError(false);
          setLoading(false);
          if (data.realtime?.url && data.realtime?.anonKey && data.realtime?.channel) {
            setRealtimeConfig((prev) =>
              prev?.channel === data.realtime.channel ? prev : data.realtime
            );
          }
          if (data.activeWelcome) {
            enqueueWelcome(data.activeWelcome, false);
          }
        } catch {
          // Parse error
        }
      });

      eventSource.addEventListener("welcome", (e) => {
        try {
          const item: LcdWelcomeItem = JSON.parse(e.data);
          enqueueWelcome(item, true);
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

    // Polling fallback every 2 seconds
    const pollInterval = setInterval(() => {
      fetchState(token);
    }, 2000);

    return () => {
      if (eventSource) eventSource.close();
      clearInterval(pollInterval);
    };
  }, [eventId, token, fetchState, enqueueWelcome]);

  // 3b. Supabase Realtime Broadcast subscription for cross-instance LCD welcome (§10.2)
  useEffect(() => {
    if (!realtimeConfig || tokenError) return;
    const supabase = createClient(realtimeConfig.url, realtimeConfig.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const channel = supabase
      .channel(realtimeConfig.channel)
      .on("broadcast", { event: "welcome" }, (msg) => {
        if (msg?.payload) {
          enqueueWelcome(msg.payload as LcdWelcomeItem, true);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [realtimeConfig, tokenError, enqueueWelcome]);

  // 4. Welcome Queue Processor (§10.2)
  // Displays a welcome for full welcomeDurationSeconds when idle queue,
  // or smoothly preempts after MIN_QUEUED_DISPLAY_MS (1200ms) when the next guest arrives.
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

  // Helper for initials
  const getInitials = (name: string) => {
    if (!name) return "P";
    const parts = name.trim().split(" ");
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  };

  // If token is invalid (§10.2: black screen + "Sai token hiển thị")
  if (tokenError) {
    return (
      <div style={{
        height: "100vh",
        backgroundColor: "#000",
        color: "#fff",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        fontFamily: "sans-serif"
      }}>
        <h1 style={{ fontSize: "28px", fontWeight: "bold", color: "#EF4444", marginBottom: "8px" }}>
          Sai token hiển thị
        </h1>
        <p style={{ color: "#94A3B8", fontSize: "16px" }}>
          Vui lòng kiểm tra lại liên kết màn hình LCD hoặc cấu hình sự kiện trong Admin.
        </p>
      </div>
    );
  }

  if (loading && !eventInfo) {
    return (
      <div style={{
        height: "100vh",
        backgroundColor: "#06132D",
        color: "#00D2D3",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        fontFamily: "sans-serif",
        fontSize: "24px",
        fontWeight: "bold"
      }}>
        Đang khởi tạo màn hình LCD Picity...
      </div>
    );
  }

  return (
    <div style={{
      width: "100vw",
      height: "100vh",
      overflow: "hidden",
      backgroundColor: "#06132D",
      color: "#FFFFFF",
      fontFamily: "system-ui, -apple-system, 'Be Vietnam Pro', sans-serif",
      position: "relative",
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between"
    }}>
      {/* Background Graphic Accents */}
      <div style={{
        position: "absolute",
        top: "-15%",
        left: "-10%",
        width: "50vw",
        height: "50vw",
        borderRadius: "50%",
        background: "radial-gradient(circle, rgba(10, 41, 105, 0.45) 0%, rgba(6, 19, 45, 0) 70%)",
        pointerEvents: "none"
      }} />
      <div style={{
        position: "absolute",
        bottom: "-15%",
        right: "-10%",
        width: "50vw",
        height: "50vw",
        borderRadius: "50%",
        background: "radial-gradient(circle, rgba(0, 210, 211, 0.12) 0%, rgba(6, 19, 45, 0) 70%)",
        pointerEvents: "none"
      }} />

      {/* TOP HEADER */}
      <header style={{
        padding: "28px 48px",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        zIndex: 10,
        borderBottom: "1px solid rgba(255, 255, 255, 0.08)"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
          {/* Logo Badge */}
          <div style={{
            fontSize: "24px",
            fontWeight: 900,
            letterSpacing: "2px",
            color: "#00D2D3",
            padding: "8px 18px",
            border: "2px solid #00D2D3",
            borderRadius: "8px",
            textTransform: "uppercase"
          }}>
            PICITY
          </div>
          <div>
            <h1 style={{ fontSize: "28px", fontWeight: 800, margin: 0, letterSpacing: "0.5px" }}>
              {eventInfo?.name}
            </h1>
            <div style={{ fontSize: "16px", color: "#94A3B8", marginTop: "4px" }}>
              📍 {eventInfo?.location}
            </div>
          </div>
        </div>

        {/* Counter Stats Card */}
        <div style={{
          display: "flex",
          gap: "28px",
          backgroundColor: "rgba(10, 41, 105, 0.6)",
          border: "1px solid rgba(0, 210, 211, 0.3)",
          borderRadius: "14px",
          padding: "12px 28px",
          backdropFilter: "blur(10px)"
        }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: "14px", color: "#94A3B8", textTransform: "uppercase", letterSpacing: "1px" }}>
              Đã check-in
            </div>
            <div style={{ fontSize: "36px", fontWeight: 900, color: "#00D2D3", lineHeight: 1.1 }}>
              {stats.checkedIn}
            </div>
          </div>
          <div style={{ width: 1, backgroundColor: "rgba(255,255,255,0.15)" }} />
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: "14px", color: "#94A3B8", textTransform: "uppercase", letterSpacing: "1px" }}>
              Tổng đăng ký
            </div>
            <div style={{ fontSize: "36px", fontWeight: 900, color: "#FFFFFF", lineHeight: 1.1 }}>
              {stats.registered}
            </div>
          </div>
        </div>
      </header>

      {/* CENTER SCREEN: WELCOME OR IDLE */}
      <main style={{
        flex: 1,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        padding: "20px 48px",
        zIndex: 10
      }}>
        {currentWelcome ? (
          /* MÀN CHÀO (WELCOME SCREEN ON SUCCESS) (§10.2) */
          <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            animation: "fadeIn 0.4s ease-out",
            maxWidth: "900px"
          }}>
            {/* Avatar Frame - The largest visual element (§10.2) */}
            <div style={{
              width: "220px",
              height: "220px",
              borderRadius: "50%",
              padding: "8px",
              background: "linear-gradient(135deg, #00D2D3 0%, #0A2969 50%, #FFD700 100%)",
              boxShadow: "0 0 50px rgba(0, 210, 211, 0.45)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              marginBottom: "28px"
            }}>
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
                      width={204}
                      height={204}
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
                        borderRadius: "50%",
                        objectFit: "cover",
                        backgroundColor: "#0A2969",
                      }}
                    />
                  );
                }

                return (
                  /* Fallback initials when LCD_DISPLAY consent is NOT granted (§25.9) */
                  <div style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: "50%",
                    backgroundColor: "#0A2969",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    fontSize: "64px",
                    fontWeight: 900,
                    color: "#00D2D3",
                    letterSpacing: "2px",
                  }}>
                    {getInitials(currentWelcome.fullName)}
                  </div>
                );
              })()}
            </div>

            {/* Welcoming Text */}
            <div style={{
              fontSize: "24px",
              color: "#00D2D3",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "4px",
              marginBottom: "8px"
            }}>
              TRÂN TRỌNG CHÀO MỪNG
            </div>

            {/* Full Name in largest font size (§10.2) */}
            <h2 style={{
              fontSize: "58px",
              fontWeight: 900,
              margin: "0 0 14px 0",
              color: "#FFFFFF",
              letterSpacing: "0.5px",
              lineHeight: 1.15,
              textShadow: "0 4px 20px rgba(0,0,0,0.6)"
            }}>
              {currentWelcome.fullName}
            </h2>

            {/* Agency Name */}
            <div style={{
              fontSize: "26px",
              fontWeight: 600,
              color: "#E2E8F0",
              marginBottom: "20px"
            }}>
              {currentWelcome.agencyName}
            </div>

            {/* Attendee Type Chip Badge (§25.2, §10.2) */}
            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
              <span style={{
                padding: "8px 24px",
                borderRadius: "30px",
                fontSize: "18px",
                fontWeight: 800,
                backgroundColor: currentWelcome.attendeeTypeColorHex || "#00D2D3",
                color: "#FFFFFF",
                letterSpacing: "1px",
                textTransform: "uppercase",
                boxShadow: "0 4px 14px rgba(0,0,0,0.4)"
              }}>
                {currentWelcome.attendeeTypeName}
              </span>

              {currentWelcome.checkedInPartySize > 1 && (
                <span style={{
                  padding: "8px 18px",
                  borderRadius: "30px",
                  fontSize: "16px",
                  fontWeight: 700,
                  backgroundColor: "rgba(255,255,255,0.15)",
                  color: "#E2E8F0"
                }}>
                  +{currentWelcome.checkedInPartySize - 1} người đi cùng
                </span>
              )}
            </div>
          </div>
        ) : (
          /* MÀN CHỜ (IDLE SCREEN) (§10.2) */
          <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            maxWidth: "800px"
          }}>
            <div style={{
              width: "120px",
              height: "120px",
              borderRadius: "50%",
              backgroundColor: "rgba(0, 210, 211, 0.1)",
              border: "2px solid rgba(0, 210, 211, 0.4)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              fontSize: "52px",
              marginBottom: "24px"
            }}>
              🎟️
            </div>

            <h2 style={{ fontSize: "42px", fontWeight: 800, margin: "0 0 16px 0", color: "#F8FAFC" }}>
              Chào mừng Quý khách đến với sự kiện
            </h2>

            <p style={{ fontSize: "20px", color: "#94A3B8", maxWidth: "600px", lineHeight: 1.5, margin: 0 }}>
              Vui lòng chuẩn bị sẵn mã QR trên thiệp mời điện tử để làm thủ tục check-in tại quầy lễ tân.
            </p>
          </div>
        )}
      </main>

      {/* BOTTOM FOOTER: RECENT CHECK-INS */}
      <footer style={{
        padding: "20px 48px",
        backgroundColor: "rgba(6, 19, 45, 0.8)",
        borderTop: "1px solid rgba(255, 255, 255, 0.08)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        zIndex: 10
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <span style={{ fontSize: "14px", fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "1px" }}>
            Khách vừa đến:
          </span>

          <div style={{ display: "flex", gap: "12px", overflowX: "hidden" }}>
            {recentCheckins.length === 0 ? (
              <span style={{ fontSize: "14px", color: "rgba(255,255,255,0.4)" }}>
                Chưa có lượt check-in nào
              </span>
            ) : (
              recentCheckins.map((rc) => (
                <div
                  key={rc.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    backgroundColor: "rgba(255, 255, 255, 0.06)",
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    borderRadius: "20px",
                    padding: "4px 12px 4px 6px"
                  }}
                >
                  <div style={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    backgroundColor: rc.attendeeTypeColorHex || "#0A2969",
                    color: "#fff",
                    fontSize: "11px",
                    fontWeight: "bold",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center"
                  }}>
                    {getInitials(rc.fullName)}
                  </div>
                  <span style={{ fontSize: "14px", fontWeight: 600 }}>{rc.fullName}</span>
                  <span style={{ fontSize: "12px", color: "#94A3B8" }}>({rc.agencyName})</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div style={{ fontSize: "13px", color: "#64748B" }}>
          Hệ thống Check-in Picity • Màn hình LCD trực tiếp
        </div>
      </footer>
    </div>
  );
}
