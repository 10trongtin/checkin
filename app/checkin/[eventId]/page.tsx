"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import jsQR from "jsqr";
import { LogoutButton } from "@/components/admin/logout-button";
import {
  formatVietnamCompactDateTime,
  formatVietnamTime,
  formatVietnamTimestamp,
} from "@/lib/format/datetime";

interface AttendeeTypeSummary {
  id: string;
  code: string;
  name: string;
  colorHex: string;
  receptionNote?: string | null;
}

interface ScanResult {
  result: "SUCCESS" | "ALREADY_CHECKED_IN" | "INVALID" | "EXPIRED" | "WRONG_EVENT";
  ticketCode?: string;
  message?: string;
  fullName?: string;
  phoneMasked?: string;
  agencyName?: string;
  attendeeType?: AttendeeTypeSummary;
  avatarUrl?: string | null;
  receptionAvatarUrl?: string | null;
  plannedGuestCount?: number;
  checkedInPartySize?: number;
  checkedInAt?: string;
  firstCheckedInAt?: string;
}

function getRegistrationStatusBadge(status?: string): {
  label: string;
  bg: string;
  color: string;
} {
  switch (status) {
    case "CHECKED_IN":
      return { label: "Đã check-in", bg: "#065F46", color: "#D1FAE5" };
    case "REGISTERED":
      return { label: "Đã có vé (Chưa check-in)", bg: "#1E40AF", color: "#DBEAFE" };
    case "PENDING_APPROVAL":
      return { label: "Chờ duyệt", bg: "#92400E", color: "#FEF3C7" };
    case "REJECTED":
      return { label: "Từ chối", bg: "#7F1D1D", color: "#FEE2E2" };
    case "CANCELLED":
      return { label: "Đã huỷ", bg: "#334155", color: "#E2E8F0" };
    default:
      return { label: status || "Không rõ", bg: "#334155", color: "#E2E8F0" };
  }
}

export default function ReceptionCheckinPage() {
  const params = useParams();
  const eventId = params.eventId as string;

  // Scanner & State
  const [scanning] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [userRole, setUserRole] = useState<string>("");
  const [torchOn, setTorchOn] = useState(false);
  const [stats, setStats] = useState<{ registered: number; checkedIn: number } | null>(null);
  const [lastResult, setLastResult] = useState<ScanResult | null>(null);
  const [manualCodeInput, setManualCodeInput] = useState("");
  const [loading, setLoading] = useState(false);

  // Modals
  const [showManualModal, setShowManualModal] = useState(false);
  const [showWalkInModal, setShowWalkInModal] = useState(false);
  const [showOfflineModal, setShowOfflineModal] = useState(false);

  // Manual lookup state (2-step lookup)
  const [manualQuery, setManualQuery] = useState("");
  const [manualLookupData, setManualLookupData] = useState<any>(null);
  const [manualLookupError, setManualLookupError] = useState<string | null>(null);
  const [manualLookupLoading, setManualLookupLoading] = useState(false);

  // Walk-in form state (all consent checkboxes default to false)
  const [eventConfig, setEventConfig] = useState<{
    slug: string;
    tenantId: string;
    name: string;
    startsAt: string;
    endsAt: string;
    location: string;
    slotsEnabled: boolean;
    companionsEnabled: boolean;
    customFields: Array<{
      key: string;
      label?: string;
      type?: "text" | "number" | "select";
      required?: boolean;
      enabled?: boolean;
      options?: string[];
    }>;
  }>({
    slug: "",
    tenantId: "",
    name: "",
    startsAt: "",
    endsAt: "",
    location: "",
    slotsEnabled: false,
    companionsEnabled: false,
    customFields: [],
  });
  const [agencies, setAgencies] = useState<any[]>([]);
  const [attendeeTypes, setAttendeeTypes] = useState<any[]>([]);
  const [timeSlots, setTimeSlots] = useState<any[]>([]);
  const [walkInForm, setWalkInForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    agencyId: "",
    attendeeTypeId: "",
    timeSlotId: "",
    plannedGuestCount: 0,
    checkInNow: true,
    consentPrivacy: false,
    forceOverCapacity: false,
    overrideReason: "",
  });
  const [walkInCustomFields, setWalkInCustomFields] = useState<Record<string, string>>({});
  const [walkInAvatarUrl, setWalkInAvatarUrl] = useState<string>("");
  const [walkInAvatarPreview, setWalkInAvatarPreview] = useState<string>("");
  const [walkInAvatarUploading, setWalkInAvatarUploading] = useState<boolean>(false);
  const [walkInError, setWalkInError] = useState<string | null>(null);
  const [walkInCapacityBlocked, setWalkInCapacityBlocked] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const roiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const autoHideTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastScannedRef = useRef<{ value: string; at: number }>({ value: "", at: 0 });
  const isCheckingInRef = useRef(false);
  const handleCheckinRef = useRef<(payloadOrCode: string) => Promise<void>>(async () => {});

  const [cameraStatus, setCameraStatus] = useState<
    "starting" | "needs_play" | "ready" | "error" | "unsupported"
  >("starting");
  const [walkInEnabled, setWalkInEnabled] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraRestartNonce, setCameraRestartNonce] = useState(0);
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Web Audio Synth for Beeps
  const playSound = (type: "success" | "warning" | "error") => {
    if (!soundEnabledRef.current || typeof window === "undefined") return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === "success") {
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      } else {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(280, ctx.currentTime);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      }
    } catch {
      // Ignore audio restriction before interaction
    }
  };

  // Schedule auto-return to scanning after 2 seconds (2000ms) for SUCCESS results;
  // ALREADY_CHECKED_IN / INVALID / EXPIRED / WRONG_EVENT must stay visible until receptionist taps to close (BT-15, BT-16).
  const clearResultAutoHide = useCallback(() => {
    if (autoHideTimerRef.current) {
      clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  }, []);

  const scheduleResultAutoHide = useCallback(() => {
    clearResultAutoHide();
    autoHideTimerRef.current = setTimeout(() => {
      setLastResult(null);
    }, 2000);
  }, [clearResultAutoHide]);

  useEffect(() => {
    return () => {
      if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
    };
  }, []);

  // Fetch Event Metadata & Stats
  const refreshStats = async () => {
    try {
      const res = await fetch(`/api/checkin/context?eventId=${encodeURIComponent(eventId)}`);
      if (res.ok) {
        const data = await res.json();
        setStats({
          registered: data.stats?.registered ?? 0,
          checkedIn: data.stats?.checkedIn ?? 0,
        });
      }
    } catch {
      // Ignore network errors in polling
    }
  };

  useEffect(() => {
    refreshStats();
    const interval = setInterval(refreshStats, 8000);
    return () => clearInterval(interval);
  }, [eventId]);

  // Load auxiliary data for Walk-in Modal
  useEffect(() => {
    async function loadAuxData() {
      try {
        const res = await fetch(`/api/checkin/context?eventId=${encodeURIComponent(eventId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.userRole) setUserRole(String(data.userRole));
          if (typeof data.walkInEnabled === "boolean") setWalkInEnabled(data.walkInEnabled);
          const rawCustom = Array.isArray(data.event?.formConfig?.customFields)
            ? data.event.formConfig.customFields.filter((f: any) => f && f.key && f.enabled !== false)
            : [];
          setEventConfig({
            slug: String(data.event?.slug || ""),
            tenantId: String(data.event?.tenantId || ""),
            name: String(data.event?.name || ""),
            startsAt: String(data.event?.startsAt || ""),
            endsAt: String(data.event?.endsAt || ""),
            location: String(data.event?.location || ""),
            slotsEnabled: Boolean(data.event?.slotsEnabled),
            companionsEnabled: Boolean(data.event?.companionsEnabled),
            customFields: rawCustom,
          });
          setAgencies(data.agencies || []);
          setAttendeeTypes(data.attendeeTypes || []);
          setTimeSlots(data.event?.slotsEnabled ? data.timeSlots || [] : []);
          setWalkInForm((prev) => ({
            ...prev,
            agencyId: prev.agencyId || data.agencies?.[0]?.id || "",
            attendeeTypeId: prev.attendeeTypeId || data.attendeeTypes?.[0]?.id || "",
            timeSlotId: data.event?.slotsEnabled
              ? prev.timeSlotId || data.timeSlots?.[0]?.id || ""
              : "",
          }));
        }
      } catch {
        // Fallback
      }
    }
    loadAuxData();
  }, [eventId]);

  // Camera Setup (iOS Safari + Android Chrome compatible)
  useEffect(() => {
    let active = true;

    async function acquireStream(): Promise<MediaStream> {
      const mediaDevices = navigator.mediaDevices;
      const attempts: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        },
        {
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        {
          video: { facingMode: "environment" },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

      let lastErr: any = null;
      for (const constraints of attempts) {
        try {
          return await mediaDevices.getUserMedia(constraints);
        } catch (err: any) {
          lastErr = err;
          if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
            throw err;
          }
        }
      }
      throw lastErr || new Error("Không thể mở camera");
    }

    function waitForVideoMetadata(video: HTMLVideoElement): Promise<void> {
      if (video.readyState >= 1) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = window.setTimeout(() => {
          video.removeEventListener("loadedmetadata", onLoaded);
          resolve();
        }, 2500);
        const onLoaded = () => {
          window.clearTimeout(timer);
          video.removeEventListener("loadedmetadata", onLoaded);
          resolve();
        };
        video.addEventListener("loadedmetadata", onLoaded);
      });
    }

    async function startCamera() {
      if (typeof window === "undefined") return;
      if (
        !window.isSecureContext &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1"
      ) {
        setCameraStatus("unsupported");
        setCameraError(
          "Trình duyệt di động yêu cầu kết nối bảo mật để bật camera. Vui lòng mở lại bằng đường dẫn https://."
        );
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus("unsupported");
        setCameraError(
          "Trình duyệt này không hỗ trợ truy cập camera. Hãy dùng Safari / Chrome phiên bản mới hoặc ô tra tay bên dưới."
        );
        return;
      }

      setCameraStatus("starting");
      setCameraError(null);

      try {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
        }

        const stream = await acquireStream();
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const track = stream.getVideoTracks()[0];
        if (track?.getCapabilities && track.applyConstraints) {
          try {
            const caps = track.getCapabilities() as any;
            if (Array.isArray(caps?.focusMode) && caps.focusMode.includes("continuous")) {
              await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] });
            }
          } catch {
            // Optional autofocus hint
          }
        }

        mediaStreamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.setAttribute("playsinline", "true");
          video.setAttribute("webkit-playsinline", "true");
          video.muted = true;
          video.autoplay = true;
          video.srcObject = stream;
          await waitForVideoMetadata(video);

          try {
            await video.play();
          } catch (playErr: any) {
            if (!active) return;
            const errName = playErr?.name || "";
            if (errName === "NotAllowedError" || errName === "AbortError") {
              setCameraStatus("needs_play");
              setCameraError(
                "Trình duyệt di động tạm chặn tự phát camera. Chạm nút bên dưới để kích hoạt quét QR."
              );
              return;
            }
            throw playErr;
          }
        }
        if (active) {
          setCameraStatus("ready");
        }
      } catch (err: any) {
        if (!active) return;
        const msg =
          err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError"
            ? "Trình duyệt chưa được cấp quyền Camera. Hãy mở cài đặt quyền trang web và bấm Bật lại camera."
            : err?.name === "NotFoundError"
            ? "Không tìm thấy camera trên thiết bị."
            : "Không thể khởi động camera. Kiểm tra xem có ứng dụng khác đang dùng camera không rồi thử lại.";
        setCameraStatus("error");
        setCameraError(msg);
      }
    }

    startCamera();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        const video = videoRef.current;
        const tracks = mediaStreamRef.current?.getVideoTracks() || [];
        const hasLiveTrack = tracks.some((t) => t.readyState === "live");
        if (!hasLiveTrack) {
          setCameraRestartNonce((n) => n + 1);
        } else if (video && video.paused) {
          video
            .play()
            .then(() => {
              if (active) setCameraStatus("ready");
            })
            .catch(() => {
              if (!active) return;
              setCameraStatus("needs_play");
              setCameraError("Camera tạm dừng khi chuyển màn hình. Chạm để tiếp tục quét QR.");
            });
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
    };
  }, [cameraRestartNonce]);

  // Pause scanning whenever a modal or the full-screen scan result is active
  const shouldPauseScanning =
    !scanning ||
    cameraStatus !== "ready" ||
    showManualModal ||
    showWalkInModal ||
    showOfflineModal ||
    lastResult !== null;

  useEffect(() => {
    if (shouldPauseScanning) return;

    let cancelled = false;
    let rafId = 0;
    let lastDecodeAt = 0;
    let isDecoding = false;

    const BarcodeDetectorCtor =
      typeof window !== "undefined" ? (window as any).BarcodeDetector : undefined;
    let barcodeDetector: any = null;
    if (BarcodeDetectorCtor) {
      try {
        barcodeDetector = new BarcodeDetectorCtor({ formats: ["qr_code"] });
      } catch {
        barcodeDetector = null;
      }
    }

    const decodeTick = async (now: number) => {
      if (cancelled) return;
      rafId = window.requestAnimationFrame(decodeTick);

      if (now - lastDecodeAt < 130 || isDecoding || isCheckingInRef.current) {
        return;
      }

      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return;
      }

      lastDecodeAt = now;
      isDecoding = true;

      try {
        let decodedText = "";
        const vw = video.videoWidth;
        const vh = video.videoHeight;

        const detectWithCanvas = async (
          targetCanvas: HTMLCanvasElement,
          sx: number,
          sy: number,
          sw: number,
          sh: number,
          outW: number,
          outH: number
        ): Promise<string> => {
          if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
            targetCanvas.width = outW;
            targetCanvas.height = outH;
          }
          const ctx = targetCanvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return "";

          ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);

          if (barcodeDetector) {
            try {
              const codes = await barcodeDetector.detect(targetCanvas);
              if (codes && codes.length > 0 && codes[0]?.rawValue) {
                return String(codes[0].rawValue).trim();
              }
            } catch {
              // Fall through to jsQR
            }
          }

          const imageData = ctx.getImageData(0, 0, outW, outH);
          const qr = jsQR(imageData.data, outW, outH, {
            inversionAttempts: "attemptBoth",
          });
          return qr?.data ? qr.data.trim() : "";
        };

        if (!roiCanvasRef.current) {
          roiCanvasRef.current = document.createElement("canvas");
        }
        if (!canvasRef.current) {
          canvasRef.current = document.createElement("canvas");
        }

        const minSide = Math.min(vw, vh);
        const roiSize = Math.max(120, Math.round(minSide * 0.65));
        const roiX = Math.max(0, Math.round((vw - roiSize) / 2));
        const roiY = Math.max(0, Math.round((vh - roiSize) / 2));
        const roiOutSize = Math.min(roiSize, 720);

        decodedText = await detectWithCanvas(
          roiCanvasRef.current,
          roiX,
          roiY,
          roiSize,
          roiSize,
          roiOutSize,
          roiOutSize
        );

        if (!decodedText && roiOutSize > 480) {
          decodedText = await detectWithCanvas(
            roiCanvasRef.current,
            roiX,
            roiY,
            roiSize,
            roiSize,
            480,
            480
          );
        }

        if (!decodedText) {
          if (barcodeDetector) {
            try {
              const directCodes = await barcodeDetector.detect(video);
              if (directCodes && directCodes.length > 0 && directCodes[0]?.rawValue) {
                decodedText = String(directCodes[0].rawValue).trim();
              }
            } catch {
              // Ignore direct video detect error
            }
          }
          if (!decodedText) {
            const maxDim = 720;
            const scale = Math.min(1, maxDim / Math.max(vw, vh));
            const targetWidth = Math.max(1, Math.round(vw * scale));
            const targetHeight = Math.max(1, Math.round(vh * scale));
            decodedText = await detectWithCanvas(
              canvasRef.current,
              0,
              0,
              vw,
              vh,
              targetWidth,
              targetHeight
            );
          }
        }

        if (decodedText && !cancelled) {
          const currentTime = Date.now();
          const last = lastScannedRef.current;
          if (decodedText !== last.value || currentTime - last.at > 3000) {
            lastScannedRef.current = { value: decodedText, at: currentTime };
            await handleCheckinRef.current(decodedText);
          }
        }
      } finally {
        isDecoding = false;
      }
    };

    rafId = window.requestAnimationFrame(decodeTick);

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [shouldPauseScanning]);

  // Torch Toggle
  const toggleTorch = async () => {
    if (!mediaStreamRef.current) return;
    const videoTrack = mediaStreamRef.current.getVideoTracks()[0];
    if (videoTrack) {
      try {
        const capabilities = videoTrack.getCapabilities?.() as any;
        if (capabilities?.torch) {
          const nextState = !torchOn;
          await (videoTrack as any).applyConstraints({
            advanced: [{ torch: nextState }],
          });
          setTorchOn(nextState);
        } else {
          setLastResult({
            result: "INVALID",
            message: "Thiết bị này không hỗ trợ bật đèn flash từ trình duyệt.",
          });
          clearResultAutoHide();
        }
      } catch {
        // Ignore
      }
    }
  };

  // Perform Checkin Request (QR payload or ticket code)
  const handleCheckin = useCallback(
    async (payloadOrCode: string) => {
      if (isCheckingInRef.current || !payloadOrCode.trim()) return;
      isCheckingInRef.current = true;
      setLoading(true);

      try {
        const res = await fetch("/api/checkin/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            payload: payloadOrCode.trim(),
            eventId,
          }),
        });

        const data: ScanResult = await res.json();
        setLastResult(data);
        if (data.result === "SUCCESS") {
          scheduleResultAutoHide();
          playSound("success");
          refreshStats();
        } else {
          clearResultAutoHide();
          if (data.result === "ALREADY_CHECKED_IN") {
            playSound("warning");
          } else {
            playSound("error");
          }
        }
      } catch {
        setLastResult({
          result: "INVALID",
          message: "Không thể kết nối máy chủ, vui lòng thử lại.",
        });
        clearResultAutoHide();
        playSound("error");
      } finally {
        isCheckingInRef.current = false;
        setLoading(false);
        setManualCodeInput("");
      }
    },
    [eventId, clearResultAutoHide, scheduleResultAutoHide]
  );

  useEffect(() => {
    handleCheckinRef.current = handleCheckin;
  }, [handleCheckin]);

  // Manual Lookup Step 1
  const performManualSearch = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setManualLookupLoading(true);
    setManualLookupData(null);
    setManualLookupError(null);

    try {
      const isPhone = /^[0-9+ ]{8,15}$/.test(trimmed);
      const body = isPhone
        ? { eventId, phone: trimmed }
        : { eventId, ticketCode: trimmed.toUpperCase() };

      const res = await fetch("/api/checkin/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (res.ok && data.found) {
        setManualLookupData(data.registration);
      } else {
        setManualLookupError(
          data.error?.message || "Không tìm thấy khách mời khớp với thông tin đã nhập."
        );
      }
    } catch {
      setManualLookupError("Không thể kết nối máy chủ để tra cứu.");
    } finally {
      setManualLookupLoading(false);
    }
  };

  const handleManualSearch = async () => {
    await performManualSearch(manualQuery);
  };

  // Manual Lookup Step 2 (Confirm)
  const handleConfirmManualCheckin = async () => {
    if (!manualLookupData) return;
    setManualLookupLoading(true);

    try {
      const res = await fetch("/api/checkin/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          ticketCode: manualLookupData.ticketCode,
          confirm: true,
        }),
      });

      const data: ScanResult = await res.json();
      setLastResult(data);
      if (data.result === "SUCCESS") {
        scheduleResultAutoHide();
      } else {
        clearResultAutoHide();
      }
      setShowManualModal(false);
      setManualLookupData(null);
      setManualLookupError(null);
      setManualQuery("");

      if (data.result === "SUCCESS") {
        playSound("success");
        refreshStats();
      } else {
        playSound("warning");
      }
    } catch {
      setManualLookupError("Không thể xác nhận check-in, vui lòng thử lại.");
    } finally {
      setManualLookupLoading(false);
    }
  };

  // Unified input handler on main screen: phone number -> 2-step manual lookup; QR/ticketCode -> scan verify
  const handleMainInputSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCodeInput.trim();
    if (!trimmed) return;
    const isPhoneInput = /^(\+?84|0)[0-9\s]{7,13}$/.test(trimmed);
    if (isPhoneInput) {
      setManualCodeInput("");
      setManualQuery(trimmed);
      setShowManualModal(true);
      performManualSearch(trimmed);
      return;
    }
    handleCheckin(trimmed);
  };

  // Manual resume for iOS/Safari autoplay blocks
  const handleManualCameraPlay = async () => {
    const video = videoRef.current;
    const tracks = mediaStreamRef.current?.getVideoTracks() || [];
    const hasLiveTrack = tracks.some((t) => t.readyState === "live");
    if (video && hasLiveTrack) {
      try {
        await video.play();
        setCameraError(null);
        setCameraStatus("ready");
        return;
      } catch {
        setCameraStatus("error");
        setCameraError("Không thể phát luồng camera. Hãy kiểm tra quyền Camera rồi bấm Bật lại camera.");
        return;
      }
    }
    setCameraRestartNonce((n) => n + 1);
  };

  const handleWalkInAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setWalkInError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setWalkInError("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP (<= 5MB).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setWalkInError("Dung lượng ảnh vượt quá 5MB.");
      return;
    }
    setWalkInAvatarUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      if (eventConfig.slug) form.append("eventSlug", eventConfig.slug);
      if (eventConfig.tenantId) form.append("tenantId", eventConfig.tenantId);

      const res = await fetch("/api/public/uploads/avatar", {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok || !json.avatarUrl) {
        setWalkInError(json.error?.message || "Tải ảnh đại diện thất bại.");
        return;
      }
      setWalkInAvatarUrl(json.avatarUrl);
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") setWalkInAvatarPreview(reader.result);
      };
      reader.readAsDataURL(file);
    } catch {
      setWalkInError("Lỗi kết nối khi tải ảnh đại diện.");
    } finally {
      setWalkInAvatarUploading(false);
    }
  };

  // Walk-in Submit
  const handleWalkInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWalkInError(null);

    const trimmedEmail = walkInForm.email.trim().toLowerCase();
    if (
      !walkInForm.fullName.trim() ||
      !walkInForm.phone.trim() ||
      !trimmedEmail ||
      !walkInForm.agencyId ||
      !walkInForm.attendeeTypeId
    ) {
      setWalkInError("Vui lòng điền đủ họ tên, số điện thoại, email, Sàn và loại khách.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setWalkInError("Vui lòng nhập địa chỉ email hợp lệ.");
      return;
    }

    for (const cf of eventConfig.customFields) {
      const val = (walkInCustomFields[cf.key] || "").trim();
      if (cf.required && !val) {
        setWalkInError(`Vui lòng điền thông tin bắt buộc: ${cf.label || cf.key}.`);
        return;
      }
    }

    if (walkInAvatarUploading) {
      setWalkInError("Ảnh đại diện đang được tải lên, vui lòng đợi giây lát.");
      return;
    }

    if (!walkInForm.consentPrivacy) {
      setWalkInError("Khách cần tích đồng ý với Chính sách quyền riêng tư để hoàn tất đăng ký.");
      return;
    }

    if (walkInForm.forceOverCapacity && !walkInForm.overrideReason.trim()) {
      setWalkInError("Vui lòng nhập lý do xác nhận vượt sức chứa.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/checkin/walk-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          fullName: walkInForm.fullName.trim(),
          phone: walkInForm.phone.trim(),
          email: trimmedEmail,
          avatarUrl: walkInAvatarUrl || undefined,
          agencyId: walkInForm.agencyId,
          attendeeTypeId: walkInForm.attendeeTypeId,
          timeSlotId: eventConfig.slotsEnabled ? walkInForm.timeSlotId || undefined : undefined,
          plannedGuestCount: eventConfig.companionsEnabled ? walkInForm.plannedGuestCount : 0,
          customFields: walkInCustomFields,
          checkInNow: walkInForm.checkInNow,
          forceOverCapacity: walkInForm.forceOverCapacity,
          overrideReason: walkInForm.forceOverCapacity ? walkInForm.overrideReason.trim() : undefined,
          consents: [
            { purposeKey: "PRIVACY_POLICY", granted: walkInForm.consentPrivacy },
          ],
        }),
      });

      const data = await res.json();
      if (res.ok) {
        const submittedName = walkInForm.fullName.trim();
        setShowWalkInModal(false);
        setWalkInCapacityBlocked(false);
        setWalkInError(null);
        setWalkInCustomFields({});
        setWalkInAvatarUrl("");
        setWalkInAvatarPreview("");
        setWalkInForm((prev) => ({
          ...prev,
          fullName: "",
          phone: "",
          email: "",
          plannedGuestCount: 0,
          checkInNow: true,
          consentPrivacy: false,
          forceOverCapacity: false,
          overrideReason: "",
        }));
        refreshStats();

        if (data.checkinResult) {
          setLastResult({
            ...data.checkinResult,
            ticketCode: data.checkinResult.ticketCode || data.ticketCode || undefined,
          });
          scheduleResultAutoHide();
          playSound("success");
        } else {
          setLastResult({
            result: "SUCCESS",
            ticketCode: data.ticketCode || undefined,
            checkedInAt: data.checkedInAt || undefined,
            message: `Đã tạo vé thành công! Mã vé: ${data.ticketCode || "—"}`,
            fullName: submittedName,
          });
          scheduleResultAutoHide();
          playSound("success");
        }
      } else {
        const errCode = data.error?.code || "";
        if (res.status === 409 && errCode.endsWith("_FULL")) {
          setWalkInCapacityBlocked(true);
        }
        setWalkInError(data.error?.message || "Đăng ký tại quầy chưa thành công.");
      }
    } catch {
      setWalkInError("Không thể kết nối máy chủ, vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#06132D",
        color: "#F8FAFC",
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Header: Event Metadata (BT-79) + Realtime Checked-In / Registered Counter (BT-19) */}
      <header
        style={{
          padding: "12px 18px",
          backgroundColor: "#0A2969",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", minWidth: 0 }}>
          {(userRole === "ADMIN" || userRole === "EVENT_MANAGER") && (
            <Link
              href={`/admin/events/${eventId}/dashboard`}
              style={{
                padding: "5px 10px",
                borderRadius: "8px",
                backgroundColor: "rgba(255,255,255,0.12)",
                border: "1px solid rgba(255,255,255,0.22)",
                color: "#F8FAFC",
                fontSize: "12px",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              ← Về quản trị
            </Link>
          )}
          <div
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: "#10B981",
              flexShrink: 0,
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <h1
                style={{
                  fontSize: "14px",
                  fontWeight: 800,
                  margin: 0,
                  letterSpacing: "0.5px",
                }}
              >
                LỄ TÂN CHECK-IN
              </h1>
              {eventConfig.name && (
                <span
                  data-testid="checkin-event-name"
                  style={{
                    fontSize: "14px",
                    fontWeight: 700,
                    color: "#00D2D3",
                  }}
                >
                  • {eventConfig.name}
                </span>
              )}
            </div>
            {(eventConfig.startsAt || eventConfig.location) && (
              <div
                data-testid="checkin-event-meta"
                style={{
                  fontSize: "12px",
                  color: "#CBD5E1",
                  marginTop: "2px",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                {eventConfig.startsAt && (
                  <span>
                    🕒 {formatVietnamCompactDateTime(eventConfig.startsAt)}
                    {eventConfig.endsAt ? ` – ${formatVietnamTime(eventConfig.endsAt)}` : ""}
                  </span>
                )}
                {eventConfig.location && <span>📍 {eventConfig.location}</span>}
              </div>
            )}
          </div>
        </div>

        {/* Realtime counter: Đã check-in: X / Tổng đăng ký: Y (BT-19) */}
        <div
          data-testid="checkin-stats-badge"
          style={{
            backgroundColor: "rgba(0, 210, 211, 0.14)",
            border: "1px solid rgba(0, 210, 211, 0.45)",
            borderRadius: "999px",
            padding: "6px 14px",
            fontSize: "13px",
            fontWeight: 600,
            color: "#E2E8F0",
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {stats === null ? (
            <span style={{ color: "#94A3B8" }}>Đang tải số liệu…</span>
          ) : (
            <>
              <span>Đã check-in:</span>
              <strong style={{ color: "#00D2D3", fontSize: "16px", fontWeight: 800 }}>
                {stats.checkedIn}
              </strong>
              <span style={{ color: "#94A3B8" }}>/ Tổng đăng ký:</span>
              <strong style={{ color: "#FFFFFF", fontSize: "16px", fontWeight: 800 }}>
                {stats.registered}
              </strong>
            </>
          )}
        </div>
      </header>

      {/* Main Content: Wide Dominant Camera Viewfinder (BT-20) + Manual Lookup Input */}
      <main
        style={{
          flex: 1,
          width: "100%",
          maxWidth: "1080px",
          margin: "0 auto",
          padding: "16px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "14px",
        }}
      >
        {/* Large Camera Viewport */}
        <div
          data-testid="checkin-camera-viewport"
          style={{
            position: "relative",
            width: "100%",
            height: "min(62vh, 580px)",
            minHeight: "300px",
            backgroundColor: "#000",
            borderRadius: "16px",
            overflow: "hidden",
            border: "2px solid rgba(0, 210, 211, 0.45)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
          }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />

          {/* Camera Overlay Controls (Torch & Sound) */}
          <div
            style={{
              position: "absolute",
              top: "12px",
              right: "12px",
              display: "flex",
              gap: "8px",
              zIndex: 4,
            }}
          >
            <button
              type="button"
              onClick={toggleTorch}
              aria-label="Bật hoặc tắt đèn flash"
              style={{
                padding: "6px 10px",
                backgroundColor: torchOn ? "#F59E0B" : "rgba(15, 23, 42, 0.75)",
                border: "1px solid rgba(255,255,255,0.2)",
                color: "#fff",
                borderRadius: "999px",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: 600,
              }}
            >
              🔦 {torchOn ? "Tắt đèn" : "Đèn"}
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              aria-label="Bật hoặc tắt âm báo"
              style={{
                padding: "6px 10px",
                backgroundColor: "rgba(15, 23, 42, 0.75)",
                border: "1px solid rgba(255,255,255,0.2)",
                color: "#fff",
                borderRadius: "999px",
                cursor: "pointer",
                fontSize: "12px",
              }}
            >
              {soundEnabled ? "🔊" : "🔇"}
            </button>
          </div>

          {/* QR Viewfinder Target */}
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: "220px",
              height: "220px",
              border: "2px solid #00D2D3",
              borderRadius: "18px",
              boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.42)",
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: -2,
                left: -2,
                width: 24,
                height: 24,
                borderTop: "4px solid #fff",
                borderLeft: "4px solid #fff",
                borderRadius: "6px 0 0 0",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: -2,
                right: -2,
                width: 24,
                height: 24,
                borderTop: "4px solid #fff",
                borderRight: "4px solid #fff",
                borderRadius: "0 6px 0 0",
              }}
            />
            <div
              style={{
                position: "absolute",
                bottom: -2,
                left: -2,
                width: 24,
                height: 24,
                borderBottom: "4px solid #fff",
                borderLeft: "4px solid #fff",
                borderRadius: "0 0 0 6px",
              }}
            />
            <div
              style={{
                position: "absolute",
                bottom: -2,
                right: -2,
                width: 24,
                height: 24,
                borderBottom: "4px solid #fff",
                borderRight: "4px solid #fff",
                borderRadius: "0 0 6px 0",
              }}
            />
          </div>

          <div
            style={{
              position: "absolute",
              bottom: "12px",
              left: "50%",
              transform: "translateX(-50%)",
              backgroundColor: "rgba(6, 19, 45, 0.8)",
              padding: "5px 14px",
              borderRadius: "999px",
              fontSize: "12px",
              color: "#E2E8F0",
              whiteSpace: "nowrap",
            }}
          >
            {cameraStatus === "ready"
              ? "Đưa mã QR vào khung giữa để quét tự động"
              : cameraStatus === "starting"
              ? "Đang khởi động camera…"
              : "Chế độ nhập SĐT hoặc mã vé"}
          </div>

          {(cameraStatus === "needs_play" ||
            cameraStatus === "error" ||
            cameraStatus === "unsupported") &&
            cameraError && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundColor: "rgba(6, 19, 45, 0.92)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "20px",
                  textAlign: "center",
                  gap: "12px",
                  zIndex: 5,
                }}
              >
                <p
                  style={{
                    margin: 0,
                    fontSize: "14px",
                    lineHeight: 1.5,
                    color: cameraStatus === "needs_play" ? "#E2E8F0" : "#FCA5A5",
                    maxWidth: "360px",
                  }}
                >
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={
                    cameraStatus === "needs_play"
                      ? handleManualCameraPlay
                      : () => setCameraRestartNonce((n) => n + 1)
                  }
                  style={{
                    padding: "10px 18px",
                    minHeight: "44px",
                    borderRadius: "10px",
                    border: "none",
                    backgroundColor: "#00D2D3",
                    color: "#0A2969",
                    fontWeight: 800,
                    fontSize: "13px",
                    cursor: "pointer",
                  }}
                >
                  {cameraStatus === "needs_play" ? "Chạm để kích hoạt camera" : "Bật lại camera"}
                </button>
              </div>
            )}
        </div>

        {/* Ô tra tay / quét mã (SĐT hoặc mã vé) */}
        <form onSubmit={handleMainInputSubmit} style={{ display: "flex", gap: "8px" }}>
          <input
            type="text"
            aria-label="Nhập hoặc quét mã vé"
            placeholder="Nhập SĐT hoặc nhập/quét máy đọc mã vé (VD: 0901234567, PCT-8K2F9A)…"
            value={manualCodeInput}
            onChange={(e) => setManualCodeInput(e.target.value)}
            style={{
              flex: 1,
              height: "48px",
              padding: "0 14px",
              borderRadius: "12px",
              border: "1px solid #334155",
              backgroundColor: "#0F172A",
              color: "#fff",
              fontSize: "15px",
            }}
          />
          <button
            type="submit"
            disabled={loading || !manualCodeInput.trim()}
            style={{
              height: "48px",
              padding: "0 22px",
              backgroundColor: "#0A2969",
              border: "1px solid #00D2D3",
              color: "#FFFFFF",
              borderRadius: "12px",
              fontWeight: 800,
              cursor: "pointer",
              fontSize: "14px",
              whiteSpace: "nowrap",
            }}
          >
            Quét
          </button>
        </form>

        {/* Compact Auxiliary Bar: Đăng ký tại quầy | Danh sách dự phòng khi mất mạng | Đăng xuất */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
            paddingTop: "4px",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            {walkInEnabled ? (
              <button
                type="button"
                data-testid="checkin-walkin-btn"
                onClick={() => {
                  setWalkInError(null);
                  setWalkInCapacityBlocked(false);
                  setWalkInForm((prev) => ({
                    ...prev,
                    consentPrivacy: false,
                    forceOverCapacity: false,
                    overrideReason: "",
                  }));
                  setShowWalkInModal(true);
                }}
                style={{
                  padding: "8px 12px",
                  backgroundColor: "rgba(255,255,255,0.08)",
                  border: "1px solid rgba(255,255,255,0.16)",
                  color: "#E2E8F0",
                  borderRadius: "10px",
                  cursor: "pointer",
                  fontSize: "12px",
                  fontWeight: 600,
                }}
              >
                + Đăng ký tại quầy
              </button>
            ) : (
              <span
                data-testid="checkin-walkin-disabled-badge"
                style={{
                  padding: "8px 12px",
                  backgroundColor: "rgba(255,255,255,0.04)",
                  border: "1px dashed rgba(255,255,255,0.2)",
                  color: "#94A3B8",
                  borderRadius: "10px",
                  fontSize: "12px",
                  fontWeight: 600,
                }}
              >
                Đăng ký tại quầy đang tắt
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowOfflineModal(true)}
              style={{
                padding: "8px 12px",
                backgroundColor: "rgba(255,255,255,0.08)",
                border: "1px solid rgba(255,255,255,0.16)",
                color: "#FCA5A5",
                borderRadius: "10px",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: 600,
              }}
            >
              Danh sách dự phòng khi mất mạng
            </button>
          </div>

          <LogoutButton
            label="Đăng xuất"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
          />
        </div>
      </main>

      {/* FULL-SCREEN SINGLE-COLOR SCAN RESULT OVERLAY (Green = Valid, Red = Duplicate / Invalid / Expired / Pending) */}
      {lastResult && (
        <div
          role="status"
          aria-live="assertive"
          onClick={() => setLastResult(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 999,
            backgroundColor: lastResult.result === "SUCCESS" ? "#059669" : "#DC2626",
            color: "#FFFFFF",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            textAlign: "center",
            padding: "24px",
            cursor: "pointer",
            userSelect: "none",
          }}
        >
          {/* Large Icon */}
          <div
            style={{
              width: "84px",
              height: "84px",
              borderRadius: "50%",
              backgroundColor: "rgba(255,255,255,0.2)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              fontSize: "44px",
              fontWeight: 900,
              marginBottom: "18px",
            }}
          >
            {lastResult.result === "SUCCESS" ? "✓" : "✕"}
          </div>

          {/* Primary Status Heading */}
          <div
            style={{
              fontSize: "22px",
              fontWeight: 900,
              letterSpacing: "1.5px",
              textTransform: "uppercase",
              opacity: 0.95,
              marginBottom: "10px",
            }}
          >
            {lastResult.result === "SUCCESS"
              ? "ĐÃ CHECK-IN"
              : lastResult.result === "ALREADY_CHECKED_IN"
              ? "ĐÃ CHECK-IN RỒI"
              : "MÃ KHÔNG HỢP LỆ"}
          </div>

          {/* Small Guest Avatar Thumbnail (BT-17) */}
          {(lastResult.receptionAvatarUrl || lastResult.avatarUrl) && (
            <div
              data-testid="checkin-result-avatar"
              style={{
                width: "84px",
                height: "84px",
                borderRadius: "50%",
                overflow: "hidden",
                border: "3px solid rgba(255,255,255,0.92)",
                boxShadow: "0 8px 24px rgba(0,0,0,0.28)",
                backgroundColor: "rgba(255,255,255,0.18)",
                marginBottom: "10px",
              }}
            >
              <img
                src={(lastResult.receptionAvatarUrl || lastResult.avatarUrl) as string}
                alt={lastResult.fullName || "Ảnh khách mời"}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            </div>
          )}

          {/* Large Guest Name */}
          {lastResult.fullName && (
            <div
              style={{
                fontSize: "clamp(32px, 6vw, 52px)",
                fontWeight: 900,
                lineHeight: 1.15,
                margin: "6px 0 16px 0",
                maxWidth: "760px",
              }}
            >
              {lastResult.fullName}
            </div>
          )}

          {/* Attendee Type Chip */}
          {lastResult.attendeeType && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "10px",
                padding: "10px 26px",
                borderRadius: "999px",
                backgroundColor: lastResult.attendeeType.colorHex || "#0A2969",
                border: "2px solid #FFFFFF",
                fontSize: "20px",
                fontWeight: 800,
                boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
                marginBottom: "14px",
              }}
            >
              <span>{lastResult.attendeeType.name}</span>
            </div>
          )}

          {/* Reception Note / Agency / Message */}
          {lastResult.attendeeType?.receptionNote && (
            <div
              style={{
                fontSize: "16px",
                fontWeight: 700,
                backgroundColor: "rgba(0,0,0,0.22)",
                padding: "6px 16px",
                borderRadius: "999px",
                marginBottom: "10px",
              }}
            >
              Lưu ý lễ tân: {lastResult.attendeeType.receptionNote}
            </div>
          )}

          {lastResult.agencyName && (
            <div style={{ fontSize: "18px", fontWeight: 600, opacity: 0.95, marginBottom: "6px" }}>
              {lastResult.agencyName}
              {lastResult.phoneMasked ? ` • ${lastResult.phoneMasked}` : ""}
            </div>
          )}

          {lastResult.result === "SUCCESS" &&
            eventConfig.companionsEnabled &&
            (lastResult.plannedGuestCount ?? 0) > 0 && (
              <div
                style={{
                  fontSize: "20px",
                  fontWeight: 800,
                  backgroundColor: "rgba(255,255,255,0.18)",
                  padding: "8px 20px",
                  borderRadius: "999px",
                  marginTop: "6px",
                  marginBottom: "6px",
                }}
              >
                Đi cùng: {lastResult.plannedGuestCount} người
              </div>
            )}

          {lastResult.ticketCode && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                fontFamily: "monospace",
                fontSize: "16px",
                fontWeight: 800,
                backgroundColor: "rgba(255,255,255,0.16)",
                padding: "6px 16px",
                borderRadius: "10px",
                marginBottom: "8px",
              }}
            >
              Mã vé: {lastResult.ticketCode}
            </div>
          )}

          {lastResult.firstCheckedInAt ? (
            <div style={{ fontSize: "15px", fontWeight: 700, marginTop: "4px" }}>
              Đã quét lúc: {formatVietnamTimestamp(lastResult.firstCheckedInAt)}
            </div>
          ) : (
            lastResult.result === "SUCCESS" &&
            lastResult.checkedInAt && (
              <div style={{ fontSize: "15px", fontWeight: 700, marginTop: "4px" }}>
                Giờ check-in: {formatVietnamTimestamp(lastResult.checkedInAt)}
              </div>
            )
          )}

          {lastResult.message && (
            <div
              style={{
                fontSize: "17px",
                fontWeight: 600,
                maxWidth: "520px",
                marginTop: "8px",
                opacity: 0.95,
              }}
            >
              {lastResult.message}
            </div>
          )}

          <div
            style={{
              position: "absolute",
              bottom: "24px",
              fontSize: "13px",
              opacity: 0.9,
              fontWeight: 700,
            }}
          >
            {lastResult.result === "SUCCESS"
              ? "Tự động quay lại quét tiếp sau 2 giây (chạm màn hình để đóng ngay)"
              : "Chạm màn hình để đóng và quét tiếp"}
          </div>
        </div>
      )}

      {/* Manual Lookup 2-Step Modal */}
      {showManualModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.8)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 100,
            padding: "16px",
          }}
        >
          <div
            style={{
              backgroundColor: "#0F172A",
              border: "1px solid #334155",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "500px",
              padding: "20px",
              color: "#fff",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "16px",
              }}
            >
              <h2 style={{ fontSize: "18px", fontWeight: "bold", margin: 0 }}>
                Tra cứu tay 2 bước
              </h2>
              <button
                type="button"
                aria-label="Đóng cửa sổ tra cứu"
                onClick={() => setShowManualModal(false)}
                style={{
                  background: "none",
                  border: "none",
                  color: "#94A3B8",
                  fontSize: "18px",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            {/* Step 1: Search Form */}
            <div style={{ marginBottom: "16px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  marginBottom: "6px",
                  color: "#94A3B8",
                }}
              >
                Nhập mã vé hoặc số điện thoại khách:
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  type="text"
                  placeholder="VD: PCT-8K2F9A hoặc 0907123456"
                  value={manualQuery}
                  onChange={(e) => setManualQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleManualSearch();
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid #334155",
                    backgroundColor: "#1E293B",
                    color: "#fff",
                    fontSize: "14px",
                  }}
                />
                <button
                  type="button"
                  onClick={handleManualSearch}
                  disabled={manualLookupLoading || !manualQuery.trim()}
                  style={{
                    padding: "10px 18px",
                    backgroundColor: "#0A2969",
                    border: "1px solid #00D2D3",
                    color: "#fff",
                    borderRadius: "8px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {manualLookupLoading ? "Đang tìm…" : "Tìm"}
                </button>
              </div>
              {manualLookupError && (
                <p style={{ marginTop: "8px", fontSize: "13px", color: "#FCA5A5" }}>
                  {manualLookupError}
                </p>
              )}
            </div>

            {/* Step 2: Confirmation Card */}
            {manualLookupData && (
              <div
                style={{
                  backgroundColor: "#1E293B",
                  border: "1px solid #334155",
                  borderRadius: "10px",
                  padding: "14px",
                  marginTop: "12px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "12px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", minWidth: 0 }}>
                    {manualLookupData.avatarUrl ? (
                      <div
                        data-testid="manual-lookup-avatar"
                        style={{
                          width: "48px",
                          height: "48px",
                          borderRadius: "50%",
                          overflow: "hidden",
                          border: "2px solid #00D2D3",
                          backgroundColor: "#0F172A",
                          flexShrink: 0,
                        }}
                      >
                        <img
                          src={manualLookupData.avatarUrl}
                          alt={manualLookupData.fullName}
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      </div>
                    ) : (
                      <div
                        data-testid="manual-lookup-avatar-fallback"
                        style={{
                          width: "48px",
                          height: "48px",
                          borderRadius: "50%",
                          border: "1px solid #475569",
                          backgroundColor: "#0F172A",
                          color: "#94A3B8",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 800,
                          fontSize: "15px",
                          flexShrink: 0,
                        }}
                      >
                        {(manualLookupData.fullName || "K").trim().slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "17px", fontWeight: "bold" }}>
                        {manualLookupData.fullName}
                      </div>
                      <div style={{ fontSize: "13px", color: "#94A3B8", marginTop: "2px" }}>
                        SĐT: {manualLookupData.phoneMasked} • Sàn: {manualLookupData.agencyName}
                      </div>
                      <div style={{ fontSize: "12px", color: "#00D2D3", marginTop: "4px" }}>
                        Mã vé: {manualLookupData.ticketCode}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "6px", flexShrink: 0 }}>
                    <span
                      style={{
                        padding: "3px 10px",
                        borderRadius: "12px",
                        fontSize: "11px",
                        fontWeight: "bold",
                        backgroundColor: manualLookupData.attendeeType.colorHex,
                        color: "#fff",
                      }}
                    >
                      {manualLookupData.attendeeType.name}
                    </span>
                    {(() => {
                      const st = getRegistrationStatusBadge(manualLookupData.status);
                      return (
                        <span
                          data-testid="manual-lookup-status"
                          style={{
                            padding: "3px 10px",
                            borderRadius: "12px",
                            fontSize: "11px",
                            fontWeight: 700,
                            backgroundColor: st.bg,
                            color: st.color,
                          }}
                        >
                          {st.label}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {manualLookupData.status === "PENDING_APPROVAL" ? (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "10px",
                      backgroundColor: "#7F1D1D",
                      borderRadius: "8px",
                      fontSize: "13px",
                      fontWeight: 600,
                      color: "#FECACA",
                    }}
                  >
                    Vé này đang chờ Ban tổ chức phê duyệt nên chưa thể check-in.
                  </div>
                ) : manualLookupData.checkedInAt ? (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "10px",
                      backgroundColor: "#7F1D1D",
                      borderRadius: "8px",
                      fontSize: "13px",
                    }}
                  >
                    Khách đã check-in lúc: {formatVietnamTimestamp(manualLookupData.checkedInAt)}
                  </div>
                ) : (
                  <div style={{ marginTop: "14px" }}>
                    {eventConfig.companionsEnabled &&
                      (manualLookupData.plannedGuestCount ?? 0) > 0 && (
                        <div
                          style={{
                            marginBottom: "12px",
                            padding: "8px 12px",
                            borderRadius: "8px",
                            backgroundColor: "rgba(0, 210, 211, 0.12)",
                            border: "1px solid rgba(0, 210, 211, 0.3)",
                            fontSize: "13px",
                            fontWeight: 700,
                            color: "#E2E8F0",
                          }}
                        >
                          Đi cùng: {manualLookupData.plannedGuestCount} người
                        </div>
                      )}

                    <button
                      type="button"
                      onClick={handleConfirmManualCheckin}
                      disabled={manualLookupLoading}
                      style={{
                        width: "100%",
                        padding: "12px",
                        backgroundColor: "#059669",
                        color: "#fff",
                        border: "none",
                        borderRadius: "8px",
                        fontWeight: "bold",
                        cursor: "pointer",
                        fontSize: "14px",
                      }}
                    >
                      {manualLookupLoading ? "Đang xử lý…" : "✓ Xác nhận Check-in"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Walk-in Registration Modal */}
      {showWalkInModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.8)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 100,
            padding: "16px",
          }}
        >
          <div
            style={{
              backgroundColor: "#0F172A",
              border: "1px solid #334155",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "520px",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "20px",
              color: "#fff",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "16px",
              }}
            >
              <h2 style={{ fontSize: "18px", fontWeight: "bold", margin: 0, color: "#10B981" }}>
                Đăng ký tại quầy
              </h2>
              <button
                type="button"
                aria-label="Đóng cửa sổ đăng ký tại quầy"
                onClick={() => setShowWalkInModal(false)}
                style={{
                  background: "none",
                  border: "none",
                  color: "#94A3B8",
                  fontSize: "18px",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleWalkInSubmit}
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              {walkInError && (
                <div
                  role="alert"
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(239, 68, 68, 0.16)",
                    border: "1px solid #EF4444",
                    color: "#FECACA",
                    fontSize: "12px",
                    lineHeight: 1.4,
                  }}
                >
                  {walkInError}
                </div>
              )}

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    marginBottom: "4px",
                    color: "#94A3B8",
                  }}
                >
                  Họ và tên *
                </label>
                <input
                  type="text"
                  required
                  value={walkInForm.fullName}
                  onChange={(e) => setWalkInForm({ ...walkInForm, fullName: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #334155",
                    background: "#1E293B",
                    color: "#fff",
                  }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    marginBottom: "4px",
                    color: "#94A3B8",
                  }}
                >
                  Số điện thoại *
                </label>
                <input
                  type="tel"
                  required
                  value={walkInForm.phone}
                  onChange={(e) => setWalkInForm({ ...walkInForm, phone: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #334155",
                    background: "#1E293B",
                    color: "#fff",
                  }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    marginBottom: "4px",
                    color: "#94A3B8",
                  }}
                >
                  Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="khach@congty.com"
                  value={walkInForm.email}
                  onChange={(e) => setWalkInForm({ ...walkInForm, email: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #334155",
                    background: "#1E293B",
                    color: "#fff",
                  }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "12px",
                      marginBottom: "4px",
                      color: "#94A3B8",
                    }}
                  >
                    Sàn / Đại lý *
                  </label>
                  <select
                    value={walkInForm.agencyId}
                    onChange={(e) => setWalkInForm({ ...walkInForm, agencyId: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "6px",
                      border: "1px solid #334155",
                      background: "#1E293B",
                      color: "#fff",
                    }}
                  >
                    {agencies.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "12px",
                      marginBottom: "4px",
                      color: "#94A3B8",
                    }}
                  >
                    Loại người tham dự *
                  </label>
                  <select
                    value={walkInForm.attendeeTypeId}
                    onChange={(e) =>
                      setWalkInForm({ ...walkInForm, attendeeTypeId: e.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "6px",
                      border: "1px solid #334155",
                      background: "#1E293B",
                      color: "#fff",
                    }}
                  >
                    {attendeeTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12px",
                    marginBottom: "4px",
                    color: "#94A3B8",
                  }}
                >
                  Ảnh đại diện (tuỳ chọn, hiện trên LCD khi khách đồng ý)
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <div
                    style={{
                      width: "44px",
                      height: "44px",
                      borderRadius: "50%",
                      overflow: "hidden",
                      backgroundColor: "#1E293B",
                      border: "1px solid #334155",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {walkInAvatarPreview ? (
                      <img
                        src={walkInAvatarPreview}
                        alt="Ảnh khách"
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      <span style={{ fontSize: "16px", color: "#64748B" }}>👤</span>
                    )}
                  </div>
                  <label
                    style={{
                      padding: "6px 12px",
                      borderRadius: "6px",
                      border: "1px solid #475569",
                      backgroundColor: "#1E293B",
                      color: "#E2E8F0",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {walkInAvatarUploading ? "Đang tải..." : "Chọn ảnh tải lên"}
                    <input
                      data-testid="walkin-avatar-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleWalkInAvatarChange}
                      style={{ display: "none" }}
                    />
                  </label>
                  {walkInAvatarUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setWalkInAvatarUrl("");
                        setWalkInAvatarPreview("");
                      }}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#F87171",
                        fontSize: "12px",
                        cursor: "pointer",
                      }}
                    >
                      Xoá ảnh
                    </button>
                  )}
                </div>
              </div>

              {eventConfig.customFields.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {eventConfig.customFields.map((cf) => {
                    const val = walkInCustomFields[cf.key] || "";
                    return (
                      <div key={cf.key}>
                        <label
                          style={{
                            display: "block",
                            fontSize: "12px",
                            marginBottom: "4px",
                            color: "#94A3B8",
                          }}
                        >
                          {cf.label || cf.key} {cf.required ? "*" : ""}
                        </label>
                        {cf.type === "select" ? (
                          <select
                            data-testid={`walkin-cf-${cf.key}`}
                            required={Boolean(cf.required)}
                            value={val}
                            onChange={(e) =>
                              setWalkInCustomFields((prev) => ({
                                ...prev,
                                [cf.key]: e.target.value,
                              }))
                            }
                            style={{
                              width: "100%",
                              padding: "8px 10px",
                              borderRadius: "6px",
                              border: "1px solid #334155",
                              background: "#1E293B",
                              color: "#fff",
                            }}
                          >
                            <option value="">-- Chọn {cf.label || cf.key} --</option>
                            {(Array.isArray(cf.options) ? cf.options : []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            data-testid={`walkin-cf-${cf.key}`}
                            type={cf.type === "number" ? "number" : "text"}
                            required={Boolean(cf.required)}
                            value={val}
                            onChange={(e) =>
                              setWalkInCustomFields((prev) => ({
                                ...prev,
                                [cf.key]: e.target.value,
                              }))
                            }
                            placeholder={`Nhập ${cf.label || cf.key}…`}
                            style={{
                              width: "100%",
                              padding: "8px 10px",
                              borderRadius: "6px",
                              border: "1px solid #334155",
                              background: "#1E293B",
                              color: "#fff",
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {eventConfig.slotsEnabled && timeSlots.length > 0 && (
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "12px",
                      marginBottom: "4px",
                      color: "#94A3B8",
                    }}
                  >
                    Khung giờ tham dự
                  </label>
                  <select
                    value={walkInForm.timeSlotId}
                    onChange={(e) => setWalkInForm({ ...walkInForm, timeSlotId: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "6px",
                      border: "1px solid #334155",
                      background: "#1E293B",
                      color: "#fff",
                    }}
                  >
                    <option value="">-- Chọn khung giờ --</option>
                    {timeSlots.map((slot) => (
                      <option key={slot.id} value={slot.id}>
                        {slot.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {eventConfig.companionsEnabled && (
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "12px",
                      marginBottom: "4px",
                      color: "#94A3B8",
                    }}
                  >
                    Số người đi cùng dự kiến (0–10)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={walkInForm.plannedGuestCount}
                    onChange={(e) => {
                      const val = Math.max(
                        0,
                        Math.min(10, parseInt(e.target.value || "0", 10) || 0)
                      );
                      setWalkInForm({ ...walkInForm, plannedGuestCount: val });
                    }}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "6px",
                      border: "1px solid #334155",
                      background: "#1E293B",
                      color: "#fff",
                    }}
                  />
                </div>
              )}

              {(walkInCapacityBlocked || walkInForm.forceOverCapacity) && (
                <div
                  style={{
                    padding: "10px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(245, 158, 11, 0.12)",
                    border: "1px solid rgba(245, 158, 11, 0.45)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "12px",
                      color: "#FDE68A",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={walkInForm.forceOverCapacity}
                      onChange={(e) =>
                        setWalkInForm({ ...walkInForm, forceOverCapacity: e.target.checked })
                      }
                    />
                    <span>Xác nhận vượt sức chứa tại quầy (có lý do)</span>
                  </label>

                  {walkInForm.forceOverCapacity && (
                    <input
                      type="text"
                      required
                      placeholder="Nhập lý do vượt sức chứa (VD: Khách mời của Ban Tổ Chức)…"
                      value={walkInForm.overrideReason}
                      onChange={(e) =>
                        setWalkInForm({ ...walkInForm, overrideReason: e.target.value })
                      }
                      style={{
                        width: "100%",
                        padding: "8px 10px",
                        borderRadius: "6px",
                        border: "1px solid #F59E0B",
                        background: "#1E293B",
                        color: "#fff",
                        fontSize: "12px",
                      }}
                    />
                  )}
                </div>
              )}

              <label
                style={{
                  marginTop: "4px",
                  padding: "10px",
                  backgroundColor: "#1E293B",
                  borderRadius: "6px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  cursor: "pointer",
                }}
              >
                <span style={{ fontSize: "13px", fontWeight: "bold" }}>
                  Check-in ngay lúc tạo
                </span>
                <input
                  type="checkbox"
                  checked={walkInForm.checkInNow}
                  onChange={(e) => setWalkInForm({ ...walkInForm, checkInNow: e.target.checked })}
                  style={{ width: 18, height: 18 }}
                />
              </label>

              {/* 1 Consent: NOT pre-checked (§25.9, GÓI U5) */}
              <div
                style={{
                  fontSize: "12px",
                  color: "#CBD5E1",
                  marginTop: "4px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <label
                  style={{ display: "flex", alignItems: "flex-start", gap: "8px", cursor: "pointer" }}
                >
                  <input
                    type="checkbox"
                    data-testid="walkin-consent-checkbox-PRIVACY_POLICY"
                    checked={walkInForm.consentPrivacy}
                    onChange={(e) =>
                      setWalkInForm({ ...walkInForm, consentPrivacy: e.target.checked })
                    }
                    style={{ marginTop: "2px" }}
                  />
                  <span>
                    Tôi đã đọc và đồng ý với{" "}
                    <a
                      href="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "#00D2D3", textDecoration: "underline", fontWeight: 600 }}
                    >
                      Chính sách quyền riêng tư
                    </a>{" "}
                    <span style={{ color: "#F43F5E", fontWeight: "bold" }}>*</span>
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{
                  marginTop: "10px",
                  padding: "12px",
                  backgroundColor: "#0A2969",
                  border: "1px solid #00D2D3",
                  color: "#fff",
                  borderRadius: "8px",
                  fontWeight: "bold",
                  cursor: "pointer",
                  fontSize: "14px",
                }}
              >
                {loading ? "Đang xử lý…" : "Lưu & Tạo vé"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Offline Instructions Modal */}
      {showOfflineModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.85)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 100,
            padding: "16px",
          }}
        >
          <div
            style={{
              backgroundColor: "#0F172A",
              border: "1px solid #DC2626",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "520px",
              padding: "20px",
              color: "#fff",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "14px",
              }}
            >
              <h2 style={{ fontSize: "18px", fontWeight: "bold", margin: 0, color: "#EF4444" }}>
                Quy trình dự phòng mất mạng
              </h2>
              <button
                type="button"
                aria-label="Đóng cửa sổ dự phòng"
                onClick={() => setShowOfflineModal(false)}
                style={{
                  background: "none",
                  border: "none",
                  color: "#94A3B8",
                  fontSize: "18px",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            <ol
              style={{
                fontSize: "13px",
                lineHeight: "1.6",
                color: "#E2E8F0",
                paddingLeft: "20px",
              }}
            >
              <li>
                <strong>In danh sách giấy:</strong> Sử dụng bản in theo Sàn để lễ tân đánh dấu đối chiếu trực tiếp.
              </li>
              <li>
                <strong>Bật phát 4G:</strong> Chuyển thiết bị sang điểm phát sóng 4G/5G dự phòng nếu mạng hội trường bị gián đoạn.
              </li>
              <li>
                <strong>Danh sách chỉ-đọc:</strong> Tải sẵn danh sách về máy để tra cứu ngay khi không có mạng.
              </li>
            </ol>

            <div style={{ marginTop: "18px", display: "flex", flexWrap: "wrap", gap: "10px" }}>
              <a
                href={`/api/admin/events/${eventId}/fallback-list?format=print`}
                target="_blank"
                rel="noreferrer"
                style={{
                  flex: 1,
                  textAlign: "center",
                  padding: "10px 12px",
                  backgroundColor: "#0A2969",
                  color: "#fff",
                  borderRadius: "8px",
                  textDecoration: "none",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                🖨️ Mở bản in dự phòng
              </a>

              <a
                href={`/api/admin/events/${eventId}/fallback-list?format=xlsx`}
                download={`danh-sach-du-phong-${eventId}.xlsx`}
                style={{
                  flex: 1,
                  textAlign: "center",
                  padding: "10px 12px",
                  backgroundColor: "#334155",
                  color: "#fff",
                  borderRadius: "8px",
                  textDecoration: "none",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                📥 Tải danh sách Excel
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
