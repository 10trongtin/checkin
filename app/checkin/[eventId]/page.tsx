"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useParams } from "next/navigation";
import jsQR from "jsqr";
import { LogoutButton } from "@/components/admin/logout-button";
import { formatVietnamTime, formatVietnamTimestamp } from "@/lib/format/datetime";

interface AttendeeTypeSummary {
  id: string;
  code: string;
  name: string;
  colorHex: string;
  receptionNote?: string | null;
}

interface ScanResult {
  result: "SUCCESS" | "ALREADY_CHECKED_IN" | "INVALID" | "EXPIRED" | "WRONG_EVENT";
  message?: string;
  fullName?: string;
  phoneMasked?: string;
  agencyName?: string;
  attendeeType?: AttendeeTypeSummary;
  avatarUrl?: string | null;
  plannedGuestCount?: number;
  actualGuestCount?: number;
  checkedInPartySize?: number;
  checkedInAt?: string;
  firstCheckedInAt?: string;
}

export default function ReceptionCheckinPage() {
  const params = useParams();
  const eventId = params.eventId as string;

  // Scanner & State
  const [scanning, setScanning] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [torchOn, setTorchOn] = useState(false);
  const [stats, setStats] = useState({ registered: 0, checkedIn: 0 });
  const [lastResult, setLastResult] = useState<ScanResult | null>(null);
  const [manualCodeInput, setManualCodeInput] = useState("");
  const [loading, setLoading] = useState(false);

  // Modals
  const [showManualModal, setShowManualModal] = useState(false);
  const [showWalkInModal, setShowWalkInModal] = useState(false);
  const [showOfflineModal, setShowOfflineModal] = useState(false);

  // Manual lookup state
  const [manualQuery, setManualQuery] = useState("");
  const [manualLookupData, setManualLookupData] = useState<any>(null);
  const [manualLookupLoading, setManualLookupLoading] = useState(false);
  const [manualActualGuests, setManualActualGuests] = useState<number>(0);

  // Walk-in form state (§25.6, §25.9: mọi ô đồng ý mặc định false)
  const [eventConfig, setEventConfig] = useState({
    slotsEnabled: false,
    companionsEnabled: false,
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
    consentEvent: false,
    consentLcd: false,
    consentMarketing: false,
    forceOverCapacity: false,
    overrideReason: "",
  });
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
        osc.frequency.setValueAtTime(880, ctx.currentTime); // High pitch crisp beep
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      } else {
        // Warning / Error double buzzer
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(280, ctx.currentTime);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      }
    } catch {
      // Audio context might be restricted before interaction
    }
  };

  // Fetch Event Metadata & Stats via authorized Receptionist endpoint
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
          setEventConfig({
            slotsEnabled: Boolean(data.event?.slotsEnabled),
            companionsEnabled: Boolean(data.event?.companionsEnabled),
          });
          setAgencies(data.agencies || []);
          setAttendeeTypes(data.attendeeTypes || []);
          setTimeSlots(data.timeSlots || []);
          setWalkInForm((prev) => ({
            ...prev,
            agencyId: prev.agencyId || data.agencies?.[0]?.id || "",
            attendeeTypeId: prev.attendeeTypeId || data.attendeeTypes?.[0]?.id || "",
            timeSlotId: prev.timeSlotId || data.timeSlots?.[0]?.id || "",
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
      if (!window.isSecureContext && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
        setCameraStatus("unsupported");
        setCameraError("Trình duyệt di động yêu cầu HTTPS để bật camera. Vui lòng mở lại bằng đường dẫn https://.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus("unsupported");
        setCameraError("Trình duyệt này không hỗ trợ truy cập camera. Hãy dùng Safari / Chrome phiên bản mới hoặc nút Tra tay.");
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

        // Request continuous autofocus when hardware/browser supports it (Android Chrome / newer Safari)
        const track = stream.getVideoTracks()[0];
        if (track?.getCapabilities && track.applyConstraints) {
          try {
            const caps = track.getCapabilities() as any;
            if (Array.isArray(caps?.focusMode) && caps.focusMode.includes("continuous")) {
              await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] });
            }
          } catch {
            // Optional autofocus hint — ignore if browser rejects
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
                "Trình duyệt iOS/mobile tạm chặn tự phát camera. Chạm nút bên dưới để kích hoạt quét QR."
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
            ? "Trình duyệt chưa được cấp quyền Camera. Hãy mở Cài đặt quyền trang web cho Safari/Chrome và bấm Bật lại camera."
            : err?.name === "NotFoundError"
            ? "Không tìm thấy camera trên thiết bị."
            : `Không thể khởi động camera (${err?.name || "Lỗi"}). Kiểm tra xem có ứng dụng khác đang giữ camera không rồi thử lại.`;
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
            .catch((playErr: any) => {
              if (!active) return;
              setCameraStatus("needs_play");
              setCameraError(
                `Camera bị tạm dừng khi chuyển tab (${playErr?.name || "Autoplay"}). Chạm để tiếp tục quét QR.`
              );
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

  // Real-time QR Frame Decoder Loop (Native BarcodeDetector + jsQR universal fallback for iOS/Android)
  const shouldPauseScanning =
    !scanning ||
    cameraStatus !== "ready" ||
    showManualModal ||
    showWalkInModal ||
    showOfflineModal ||
    (lastResult !== null && lastResult.result !== "SUCCESS");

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

        // Pass 1: Crop high-resolution center ROI matching the 220x220 viewfinder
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

        // Pass 2: Medium downscale of ROI (480px) helps jsQR on high-res mobile macro noise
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

        // Pass 3: Full-frame downscale + native BarcodeDetector on video element
        if (!decodedText) {
          if (barcodeDetector) {
            try {
              const directCodes = await barcodeDetector.detect(video);
              if (directCodes && directCodes.length > 0 && directCodes[0]?.rawValue) {
                decodedText = String(directCodes[0].rawValue).trim();
              }
            } catch {
              // Ignore direct video detect error and fall back to scaled frame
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
          // 3s cooldown on the identical QR payload prevents instant double-triggering ALREADY_CHECKED_IN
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
          alert("Thiết bị này không hỗ trợ bật đèn flash từ trình duyệt.");
        }
      } catch {
        // Ignore
      }
    }
  };

  // Perform Checkin Request
  const handleCheckin = useCallback(async (payloadOrCode: string) => {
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
        playSound("success");
        refreshStats();
        // Auto hide success panel after 2s (§10.1)
        if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = setTimeout(() => {
          setLastResult(null);
        }, 2200);
      } else if (data.result === "ALREADY_CHECKED_IN") {
        playSound("warning");
        if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
      } else {
        playSound("error");
        if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
      }
    } catch (err) {
      setLastResult({
        result: "INVALID",
        message: "Lỗi kết nối máy chủ",
      });
      playSound("error");
    } finally {
      isCheckingInRef.current = false;
      setLoading(false);
      setManualCodeInput("");
    }
  }, [eventId]);

  useEffect(() => {
    handleCheckinRef.current = handleCheckin;
  }, [handleCheckin]);

  // Manual Lookup Step 1
  const handleManualSearch = async () => {
    if (!manualQuery.trim()) return;
    setManualLookupLoading(true);
    setManualLookupData(null);

    try {
      const isPhone = /^[0-9+ ]{8,15}$/.test(manualQuery.trim());
      const body = isPhone
        ? { eventId, phone: manualQuery.trim() }
        : { eventId, ticketCode: manualQuery.trim().toUpperCase() };

      const res = await fetch("/api/checkin/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (res.ok && data.found) {
        setManualLookupData(data.registration);
        setManualActualGuests(data.registration.plannedGuestCount || 0);
      } else {
        alert(data.error?.message || "Không tìm thấy khách mời");
      }
    } catch {
      alert("Lỗi khi tra cứu");
    } finally {
      setManualLookupLoading(false);
    }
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
          actualGuestCount: manualActualGuests,
        }),
      });

      const data: ScanResult = await res.json();
      setLastResult(data);
      setShowManualModal(false);
      setManualLookupData(null);
      setManualQuery("");

      if (data.result === "SUCCESS") {
        playSound("success");
        refreshStats();
        if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = setTimeout(() => setLastResult(null), 2200);
      } else {
        playSound("warning");
      }
    } catch {
      alert("Lỗi xác nhận check-in");
    } finally {
      setManualLookupLoading(false);
    }
  };

  // Manual resume for iOS/Safari autoplay blocks inside user tap gesture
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
      } catch (err: any) {
        setCameraStatus("error");
        setCameraError(
          `Không thể phát luồng camera (${err?.name || "Lỗi"}). Hãy kiểm tra quyền Camera rồi bấm Bật lại camera.`
        );
        return;
      }
    }
    setCameraRestartNonce((n) => n + 1);
  };

  // Walk-in Submit
  const handleWalkInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWalkInError(null);

    if (!walkInForm.fullName.trim() || !walkInForm.phone.trim() || !walkInForm.agencyId || !walkInForm.attendeeTypeId) {
      setWalkInError("Vui lòng điền đủ họ tên, SĐT, Sàn và loại khách.");
      return;
    }

    if (!walkInForm.consentEvent) {
      setWalkInError("Khách cần tích đồng ý xử lý dữ liệu sự kiện (mục bắt buộc theo §25.9).");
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
          email: walkInForm.email.trim() || undefined,
          agencyId: walkInForm.agencyId,
          attendeeTypeId: walkInForm.attendeeTypeId,
          timeSlotId: walkInForm.timeSlotId || undefined,
          plannedGuestCount: walkInForm.plannedGuestCount,
          actualGuestCount: walkInForm.plannedGuestCount,
          checkInNow: walkInForm.checkInNow,
          forceOverCapacity: walkInForm.forceOverCapacity,
          overrideReason: walkInForm.forceOverCapacity ? walkInForm.overrideReason.trim() : undefined,
          consents: [
            { purposeKey: "EVENT_PROCESSING", granted: walkInForm.consentEvent },
            { purposeKey: "LCD_DISPLAY", granted: walkInForm.consentLcd },
            { purposeKey: "MARKETING", granted: walkInForm.consentMarketing },
          ],
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setShowWalkInModal(false);
        setWalkInCapacityBlocked(false);
        setWalkInError(null);
        setWalkInForm((prev) => ({
          ...prev,
          fullName: "",
          phone: "",
          email: "",
          plannedGuestCount: 0,
          checkInNow: true,
          consentEvent: false,
          consentLcd: false,
          consentMarketing: false,
          forceOverCapacity: false,
          overrideReason: "",
        }));
        refreshStats();

        if (data.checkinResult) {
          setLastResult(data.checkinResult);
          playSound("success");
          if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
          autoHideTimerRef.current = setTimeout(() => setLastResult(null), 2500);
        } else {
          alert(`Đã tạo vé thành công! Mã vé: ${data.ticketCode}`);
        }
      } else {
        const errCode = data.error?.code || "";
        if (res.status === 409 && errCode.endsWith("_FULL")) {
          setWalkInCapacityBlocked(true);
        }
        setWalkInError(data.error?.message || "Đăng ký tại quầy không thành công");
      }
    } catch {
      setWalkInError("Lỗi kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#06132D", color: "#F8FAFC", fontFamily: "sans-serif" }}>
      {/* Top Header */}
      <header style={{
        padding: "12px 18px",
        backgroundColor: "#0A2969",
        borderBottom: "1px solid rgba(255,255,255,0.1)",
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "12px"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ width: 10, height: 10, borderRadius: "50%", backgroundColor: "#10B981" }} />
          <h1 style={{ fontSize: "16px", fontWeight: "bold", margin: 0, letterSpacing: "0.5px" }}>
            LỄ TÂN CHECK-IN
          </h1>
        </div>

        {/* Realtime Counter (§10.1) */}
        <div style={{
          backgroundColor: "rgba(0, 210, 211, 0.15)",
          border: "1px solid #00D2D3",
          borderRadius: "6px",
          padding: "4px 12px",
          fontSize: "13px",
          fontWeight: 600,
          color: "#00D2D3",
          display: "flex",
          gap: "14px"
        }}>
          <span>Đã check-in: <strong style={{ color: "#fff", fontSize: "15px" }}>{stats.checkedIn}</strong></span>
          <span style={{ color: "rgba(255,255,255,0.4)" }}>|</span>
          <span>Tổng đăng ký: <strong style={{ color: "#fff", fontSize: "15px" }}>{stats.registered}</strong></span>
        </div>

        {/* Action Controls */}
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            type="button" onClick={() => setSoundEnabled(!soundEnabled)}
            title="Bật/Tắt âm thanh bíp"
            style={{
              padding: "6px 10px",
              backgroundColor: soundEnabled ? "#1E293B" : "#475569",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "#fff",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: "13px"
            }}
          >
            {soundEnabled ? "🔊 Âm thanh" : "🔇 Tắt âm"}
          </button>

          <button
            type="button" onClick={toggleTorch}
            title="Bật/Tắt đèn pin"
            style={{
              padding: "6px 10px",
              backgroundColor: torchOn ? "#F59E0B" : "#1E293B",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "#fff",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: "13px"
            }}
          >
            🔦 {torchOn ? "Tắt đèn" : "Đèn pin"}
          </button>

          <button
            type="button" onClick={() => setShowManualModal(true)}
            style={{
              padding: "6px 12px",
              backgroundColor: "#2563EB",
              border: "none",
              color: "#fff",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 500
            }}
          >
            🔍 Tra tay
          </button>

          <button
            type="button"
            onClick={() => {
              setWalkInError(null);
              setWalkInCapacityBlocked(false);
              setWalkInForm((prev) => ({
                ...prev,
                consentEvent: false,
                consentLcd: false,
                consentMarketing: false,
                forceOverCapacity: false,
                overrideReason: "",
              }));
              setShowWalkInModal(true);
            }}
            style={{
              padding: "6px 12px",
              backgroundColor: "#059669",
              border: "none",
              color: "#fff",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 500
            }}
          >
            + Đăng ký tại quầy
          </button>

          <button
            type="button" onClick={() => setShowOfflineModal(true)}
            style={{
              padding: "6px 10px",
              backgroundColor: "#DC2626",
              border: "none",
              color: "#fff",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: 500
            }}
          >
            Khi mất mạng
          </button>

          <LogoutButton
            label="Đăng xuất"
            className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
          />
        </div>
      </header>

      {/* Main Scanner Section */}
      <main style={{ maxWidth: "720px", margin: "0 auto", padding: "16px", position: "relative" }}>
        {/* Camera Feed */}
        <div style={{
          position: "relative",
          width: "100%",
          aspectRatio: "4/3",
          backgroundColor: "#000",
          borderRadius: "12px",
          overflow: "hidden",
          border: "2px solid rgba(0, 210, 211, 0.4)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.5)"
        }}>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />

          {/* QR Viewfinder Target Overlay */}
          <div style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            width: "220px",
            height: "220px",
            border: "2px solid #00D2D3",
            borderRadius: "16px",
            boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.4)",
            pointerEvents: "none"
          }}>
            {/* Corner Markers */}
            <div style={{ position: "absolute", top: -2, left: -2, width: 24, height: 24, borderTop: "4px solid #fff", borderLeft: "4px solid #fff", borderRadius: "4px 0 0 0" }} />
            <div style={{ position: "absolute", top: -2, right: -2, width: 24, height: 24, borderTop: "4px solid #fff", borderRight: "4px solid #fff", borderRadius: "0 4px 0 0" }} />
            <div style={{ position: "absolute", bottom: -2, left: -2, width: 24, height: 24, borderBottom: "4px solid #fff", borderLeft: "4px solid #fff", borderRadius: "0 0 0 4px" }} />
            <div style={{ position: "absolute", bottom: -2, right: -2, width: 24, height: 24, borderBottom: "4px solid #fff", borderRight: "4px solid #fff", borderRadius: "0 0 4px 0" }} />
          </div>

          <div style={{
            position: "absolute",
            bottom: "12px",
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "rgba(0,0,0,0.7)",
            padding: "4px 14px",
            borderRadius: "20px",
            fontSize: "12px",
            color: "#E2E8F0",
            whiteSpace: "nowrap"
          }}>
            {cameraStatus === "ready"
              ? "Hướng camera vào mã QR trên thiệp mời"
              : cameraStatus === "starting"
              ? "Đang khởi động camera…"
              : "Chế độ nhập tay / máy đọc mã"}
          </div>

          {(cameraStatus === "needs_play" || cameraStatus === "error" || cameraStatus === "unsupported") &&
            cameraError && (
              <div style={{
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
                zIndex: 5
              }}>
                <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.5, color: cameraStatus === "needs_play" ? "#E2E8F0" : "#FCA5A5", maxWidth: "360px" }}>
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={cameraStatus === "needs_play" ? handleManualCameraPlay : () => setCameraRestartNonce((n) => n + 1)}
                  style={{
                    padding: "10px 18px",
                    minHeight: "44px",
                    borderRadius: "8px",
                    border: "none",
                    backgroundColor: "#00D2D3",
                    color: "#0A2969",
                    fontWeight: "bold",
                    fontSize: "13px",
                    cursor: "pointer"
                  }}
                >
                  {cameraStatus === "needs_play" ? "Chạm để kích hoạt camera" : "Bật lại camera"}
                </button>
              </div>
            )}
        </div>

        {/* Barcode/USB Gun/Manual Input (§10.1) */}
        <div style={{ marginTop: "14px" }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCheckin(manualCodeInput);
            }}
            style={{ display: "flex", gap: "8px" }}
          >
            <input
              type="text"
              aria-label="Nhập hoặc quét mã vé"
              placeholder="Hoặc nhập/quét máy đọc mã vé (VD: PCT-8K2F9A)…"
              value={manualCodeInput}
              onChange={(e) => setManualCodeInput(e.target.value)}
              style={{
                flex: 1,
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #334155",
                backgroundColor: "#0F172A",
                color: "#fff",
                fontSize: "14px"
              }}
            />
            <button
              type="submit"
              disabled={loading || !manualCodeInput.trim()}
              style={{
                padding: "10px 20px",
                backgroundColor: "#00D2D3",
                color: "#0A2969",
                border: "none",
                borderRadius: "8px",
                fontWeight: "bold",
                cursor: "pointer",
                fontSize: "14px"
              }}
            >
              Quét
            </button>
          </form>
        </div>

        {/* 3-State Result Panel (§10.1, §18.9) */}
        {lastResult && (
          <div
            role="status"
            aria-live="polite"
            style={{
              position: "fixed",
              bottom: "20px",
              left: "50%",
              transform: "translateX(-50%)",
              width: "calc(100% - 32px)",
              maxWidth: "680px",
              borderRadius: "14px",
              padding: "18px 20px",
              boxShadow: "0 12px 36px rgba(0,0,0,0.7)",
              zIndex: 99,
              transition: "opacity 0.2s ease-in-out, transform 0.2s ease-in-out",
              backgroundColor:
                lastResult.result === "SUCCESS"
                  ? "#064E3B"
                  : lastResult.result === "ALREADY_CHECKED_IN"
                  ? "#78350F"
                  : "#7F1D1D",
              border: `2px solid ${
                lastResult.result === "SUCCESS"
                  ? "#10B981"
                  : lastResult.result === "ALREADY_CHECKED_IN"
                  ? "#F59E0B"
                  : "#EF4444"
              }`,
              color: "#fff"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span style={{ fontSize: "28px" }}>
                  {lastResult.result === "SUCCESS" ? "✓" : lastResult.result === "ALREADY_CHECKED_IN" ? "⚠️" : "✕"}
                </span>
                <div>
                  <div style={{ fontSize: "20px", fontWeight: 800, letterSpacing: "0.5px" }}>
                    {lastResult.result === "SUCCESS"
                      ? "ĐÃ CHECK-IN"
                      : lastResult.result === "ALREADY_CHECKED_IN"
                      ? "ĐÃ CHECK-IN RỒI"
                      : "MÃ KHÔNG HỢP LỆ"}
                  </div>
                  <div style={{ fontSize: "13px", opacity: 0.85, marginTop: "2px" }}>
                    {lastResult.message}
                  </div>
                </div>
              </div>

              {/* Close Button for non-success states */}
              {lastResult.result !== "SUCCESS" && (
                <button
                  type="button"
                  aria-label="Đóng thông báo"
                  onClick={() => setLastResult(null)}
                  style={{
                    background: "rgba(255,255,255,0.2)",
                    border: "none",
                    color: "#fff",
                    borderRadius: "50%",
                    width: 28,
                    height: 28,
                    cursor: "pointer",
                    fontSize: "14px"
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            {/* Attendee Details Card */}
            {lastResult.fullName && (
              <div style={{
                marginTop: "14px",
                paddingTop: "14px",
                borderTop: "1px solid rgba(255,255,255,0.2)",
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px"
              }}>
                <div>
                  <div style={{ fontSize: "19px", fontWeight: "bold" }}>
                    {lastResult.fullName}
                  </div>
                  <div style={{ fontSize: "14px", opacity: 0.9, marginTop: "2px" }}>
                    {lastResult.agencyName} • {lastResult.phoneMasked}
                  </div>
                  {lastResult.firstCheckedInAt && (
                    <div style={{ fontSize: "12px", color: "#FDE68A", marginTop: "4px" }}>
                      Check-in lần đầu lúc: {formatVietnamTime(lastResult.firstCheckedInAt)}
                    </div>
                  )}
                </div>

                {/* Attendee Type Badge Chip (§25.2) */}
                {lastResult.attendeeType && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                    <span
                      style={{
                        padding: "4px 12px",
                        borderRadius: "16px",
                        fontSize: "13px",
                        fontWeight: "bold",
                        backgroundColor: lastResult.attendeeType.colorHex,
                        color: "#fff",
                        boxShadow: "0 2px 6px rgba(0,0,0,0.3)"
                      }}
                    >
                      {lastResult.attendeeType.name}
                    </span>
                    {lastResult.attendeeType.receptionNote && (
                      <span style={{ fontSize: "12px", color: "#67E8F9", marginTop: "4px" }}>
                        📌 {lastResult.attendeeType.receptionNote}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Manual Lookup Modal (§10.1, API #7) */}
      {showManualModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(0,0,0,0.8)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 100,
          padding: "16px"
        }}>
          <div style={{
            backgroundColor: "#0F172A",
            border: "1px solid #334155",
            borderRadius: "14px",
            width: "100%",
            maxWidth: "500px",
            padding: "20px",
            color: "#fff"
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: "bold", margin: 0 }}>
                Tra cứu tay 2 bước (§10.1)
              </h2>
              <button
                type="button"
                aria-label="Đóng cửa sổ tra cứu"
                onClick={() => setShowManualModal(false)}
                style={{ background: "none", border: "none", color: "#94A3B8", fontSize: "18px", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            {/* Step 1: Search Form */}
            <div style={{ marginBottom: "16px" }}>
              <label style={{ display: "block", fontSize: "13px", marginBottom: "6px", color: "#94A3B8" }}>
                Nhập mã vé hoặc số điện thoại khách:
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  type="text"
                  placeholder="VD: PCT-8K2F9A hoặc 0907123456"
                  value={manualQuery}
                  onChange={(e) => setManualQuery(e.target.value)}
                  style={{
                    flex: 1,
                    padding: "9px 12px",
                    borderRadius: "6px",
                    border: "1px solid #334155",
                    backgroundColor: "#1E293B",
                    color: "#fff",
                    fontSize: "14px"
                  }}
                />
                <button
                  type="button"
                  onClick={handleManualSearch}
                  disabled={manualLookupLoading || !manualQuery.trim()}
                  style={{
                    padding: "9px 16px",
                    backgroundColor: "#2563EB",
                    color: "#fff",
                    border: "none",
                    borderRadius: "6px",
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  {manualLookupLoading ? "Đang tìm..." : "Tìm"}
                </button>
              </div>
            </div>

            {/* Step 2: Confirmation Card */}
            {manualLookupData && (
              <div style={{
                backgroundColor: "#1E293B",
                border: "1px solid #334155",
                borderRadius: "8px",
                padding: "14px",
                marginTop: "12px"
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div style={{ fontSize: "17px", fontWeight: "bold" }}>{manualLookupData.fullName}</div>
                    <div style={{ fontSize: "13px", color: "#94A3B8", marginTop: "2px" }}>
                      SĐT: {manualLookupData.phoneMasked} • Sàn: {manualLookupData.agencyName}
                    </div>
                    <div style={{ fontSize: "12px", color: "#00D2D3", marginTop: "4px" }}>
                      Mã vé: {manualLookupData.ticketCode}
                    </div>
                  </div>
                  <span style={{
                    padding: "2px 8px",
                    borderRadius: "12px",
                    fontSize: "11px",
                    fontWeight: "bold",
                    backgroundColor: manualLookupData.attendeeType.colorHex,
                    color: "#fff"
                  }}>
                    {manualLookupData.attendeeType.name}
                  </span>
                </div>

                {manualLookupData.checkedInAt ? (
                  <div style={{ marginTop: "12px", padding: "8px", backgroundColor: "#78350F", borderRadius: "6px", fontSize: "12px" }}>
                    ⚠️ Khách đã check-in lúc: {formatVietnamTimestamp(manualLookupData.checkedInAt)}
                  </div>
                ) : (
                  <div style={{ marginTop: "14px" }}>
                    {/* Actual guest count adjuster */}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
                      <span style={{ fontSize: "13px", color: "#CBD5E1" }}>Số người đi cùng thực vào:</span>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <button
                          type="button"
                          aria-label="Giảm số người đi cùng thực vào"
                          onClick={() => setManualActualGuests(Math.max(0, manualActualGuests - 1))}
                          style={{ width: 28, height: 28, borderRadius: "4px", border: "1px solid #475569", background: "#334155", color: "#fff" }}
                        >
                          -
                        </button>
                        <span style={{ fontWeight: "bold", minWidth: "20px", textAlign: "center" }}>{manualActualGuests}</span>
                        <button
                          type="button"
                          aria-label="Tăng số người đi cùng thực vào"
                          onClick={() => setManualActualGuests(manualActualGuests + 1)}
                          style={{ width: 28, height: 28, borderRadius: "4px", border: "1px solid #475569", background: "#334155", color: "#fff" }}
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleConfirmManualCheckin}
                      disabled={manualLookupLoading}
                      style={{
                        width: "100%",
                        padding: "10px",
                        backgroundColor: "#10B981",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        fontWeight: "bold",
                        cursor: "pointer",
                        fontSize: "14px"
                      }}
                    >
                      {manualLookupLoading ? "Đang xử lý..." : "✓ Xác nhận Check-in"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Walk-in Registration Modal (§25.6, API #29) */}
      {showWalkInModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(0,0,0,0.8)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 100,
          padding: "16px"
        }}>
          <div style={{
            backgroundColor: "#0F172A",
            border: "1px solid #334155",
            borderRadius: "14px",
            width: "100%",
            maxWidth: "520px",
            maxHeight: "90vh",
            overflowY: "auto",
            padding: "20px",
            color: "#fff"
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: "bold", margin: 0, color: "#10B981" }}>
                Đăng ký tại quầy (§25.6)
              </h2>
              <button
                type="button"
                aria-label="Đóng cửa sổ đăng ký tại quầy"
                onClick={() => setShowWalkInModal(false)}
                style={{ background: "none", border: "none", color: "#94A3B8", fontSize: "18px", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleWalkInSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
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
                <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "#94A3B8" }}>
                  Họ và tên *
                </label>
                <input
                  type="text"
                  required
                  value={walkInForm.fullName}
                  onChange={(e) => setWalkInForm({ ...walkInForm, fullName: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #334155", background: "#1E293B", color: "#fff" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "#94A3B8" }}>
                  Số điện thoại *
                </label>
                <input
                  type="tel"
                  required
                  value={walkInForm.phone}
                  onChange={(e) => setWalkInForm({ ...walkInForm, phone: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #334155", background: "#1E293B", color: "#fff" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "#94A3B8" }}>
                  Email (tuỳ chọn tại quầy)
                </label>
                <input
                  type="email"
                  value={walkInForm.email}
                  onChange={(e) => setWalkInForm({ ...walkInForm, email: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #334155", background: "#1E293B", color: "#fff" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "#94A3B8" }}>
                    Sàn / Đại lý *
                  </label>
                  <select
                    value={walkInForm.agencyId}
                    onChange={(e) => setWalkInForm({ ...walkInForm, agencyId: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #334155", background: "#1E293B", color: "#fff" }}
                  >
                    {agencies.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "#94A3B8" }}>
                    Loại người tham dự *
                  </label>
                  <select
                    value={walkInForm.attendeeTypeId}
                    onChange={(e) => setWalkInForm({ ...walkInForm, attendeeTypeId: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #334155", background: "#1E293B", color: "#fff" }}
                  >
                    {attendeeTypes.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {(eventConfig.slotsEnabled || timeSlots.length > 0) && timeSlots.length > 0 && (
                <div>
                  <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "#94A3B8" }}>
                    Khung giờ tham dự
                  </label>
                  <select
                    value={walkInForm.timeSlotId}
                    onChange={(e) => setWalkInForm({ ...walkInForm, timeSlotId: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #334155", background: "#1E293B", color: "#fff" }}
                  >
                    <option value="">-- Chọn khung giờ --</option>
                    {timeSlots.map((slot) => (
                      <option key={slot.id} value={slot.id}>{slot.label}</option>
                    ))}
                  </select>
                </div>
              )}

              {eventConfig.companionsEnabled && (
                <div>
                  <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "#94A3B8" }}>
                    Số người đi cùng (0–10)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={walkInForm.plannedGuestCount}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(10, parseInt(e.target.value || "0", 10) || 0));
                      setWalkInForm({ ...walkInForm, plannedGuestCount: val });
                    }}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #334155", background: "#1E293B", color: "#fff" }}
                  />
                </div>
              )}

              {(walkInCapacityBlocked || walkInForm.forceOverCapacity) && (
                <div style={{
                  padding: "10px",
                  borderRadius: "8px",
                  backgroundColor: "rgba(245, 158, 11, 0.12)",
                  border: "1px solid rgba(245, 158, 11, 0.45)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px"
                }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "#FDE68A", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={walkInForm.forceOverCapacity}
                      onChange={(e) => setWalkInForm({ ...walkInForm, forceOverCapacity: e.target.checked })}
                    />
                    <span>Xác nhận vượt sức chứa tại quầy (ghi nhật ký kiểm toán)</span>
                  </label>

                  {walkInForm.forceOverCapacity && (
                    <input
                      type="text"
                      required
                      placeholder="Nhập lý do vượt sức chứa (VD: Khách mời VIP của Ban Tổ Chức)…"
                      value={walkInForm.overrideReason}
                      onChange={(e) => setWalkInForm({ ...walkInForm, overrideReason: e.target.value })}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #F59E0B", background: "#1E293B", color: "#fff", fontSize: "12px" }}
                    />
                  )}
                </div>
              )}

              {/* Checkin Now Switch */}
              <label style={{
                marginTop: "4px",
                padding: "10px",
                backgroundColor: "#1E293B",
                borderRadius: "6px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                cursor: "pointer"
              }}>
                <span style={{ fontSize: "13px", fontWeight: "bold" }}>Check-in ngay lúc tạo</span>
                <input
                  type="checkbox"
                  checked={walkInForm.checkInNow}
                  onChange={(e) => setWalkInForm({ ...walkInForm, checkInNow: e.target.checked })}
                  style={{ width: 18, height: 18 }}
                />
              </label>

              {/* Consents (§25.9: tất cả mặc định false) */}
              <div style={{ fontSize: "12px", color: "#94A3B8", marginTop: "4px", display: "flex", flexDirection: "column", gap: "6px" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={walkInForm.consentEvent}
                    onChange={(e) => setWalkInForm({ ...walkInForm, consentEvent: e.target.checked })}
                  />
                  <span>Đồng ý xử lý dữ liệu tổ chức sự kiện (Bắt buộc) *</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={walkInForm.consentLcd}
                    onChange={(e) => setWalkInForm({ ...walkInForm, consentLcd: e.target.checked })}
                  />
                  <span>Đồng ý hiển thị tên và ảnh trên màn hình chào LCD</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={walkInForm.consentMarketing}
                    onChange={(e) => setWalkInForm({ ...walkInForm, consentMarketing: e.target.checked })}
                  />
                  <span>Đồng ý nhận thông tin ưu đãi &amp; sự kiện tiếp theo (tuỳ chọn)</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{
                  marginTop: "10px",
                  padding: "10px",
                  backgroundColor: "#059669",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  fontWeight: "bold",
                  cursor: "pointer",
                  fontSize: "14px"
                }}
              >
                {loading ? "Đang xử lý..." : "Lưu & Tạo vé"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Offline Instructions Modal (§25.10) */}
      {showOfflineModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(0,0,0,0.85)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 100,
          padding: "16px"
        }}>
          <div style={{
            backgroundColor: "#0F172A",
            border: "1px solid #DC2626",
            borderRadius: "14px",
            width: "100%",
            maxWidth: "520px",
            padding: "20px",
            color: "#fff"
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: "bold", margin: 0, color: "#EF4444" }}>
                Quy trình dự phòng mất mạng (§25.10)
              </h2>
              <button
                type="button"
                aria-label="Đóng cửa sổ dự phòng"
                onClick={() => setShowOfflineModal(false)}
                style={{ background: "none", border: "none", color: "#94A3B8", fontSize: "18px", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <ol style={{ fontSize: "13px", lineHeight: "1.6", color: "#E2E8F0", paddingLeft: "20px" }}>
              <li><strong>In danh sách giấy:</strong> Sử dụng bản in theo Sàn để lễ tân dùng bút đánh dấu đối chiếu trực tiếp.</li>
              <li><strong>Bật phát 4G:</strong> Chuyển thiết bị sang điểm phát sóng 4G/5G dự phòng nếu mạng Wifi phòng bị mất.</li>
              <li><strong>Danh sách chỉ-đọc:</strong> Tải sẵn dữ liệu danh sách về máy để tra cứu cục bộ khi không có mạng.</li>
              <li><strong>Đối soát sau sự kiện:</strong> Khi có mạng trở lại, nhập bổ sung các trường hợp đánh dấu giấy vào hệ thống.</li>
            </ol>

            <div style={{ marginTop: "18px", display: "flex", gap: "10px" }}>
              <a
                href={`/api/admin/events/${eventId}/fallback-list?format=print`}
                target="_blank"
                rel="noreferrer"
                style={{
                  flex: 1,
                  textAlign: "center",
                  padding: "10px",
                  backgroundColor: "#0A2969",
                  color: "#fff",
                  borderRadius: "6px",
                  textDecoration: "none",
                  fontWeight: "bold",
                  fontSize: "13px"
                }}
              >
                🖨️ Mở bản in dự phòng (HTML)
              </a>

              <a
                href={`/api/admin/events/${eventId}/fallback-list?format=json`}
                download={`danh-sach-du-phong-${eventId}.json`}
                style={{
                  flex: 1,
                  textAlign: "center",
                  padding: "10px",
                  backgroundColor: "#334155",
                  color: "#fff",
                  borderRadius: "6px",
                  textDecoration: "none",
                  fontWeight: "bold",
                  fontSize: "13px"
                }}
              >
                📥 Tải JSON Offline
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
