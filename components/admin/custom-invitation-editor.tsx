"use client";

import React, { useRef, useState } from "react";
import {
  CUSTOM_CARD_HEIGHT,
  CUSTOM_CARD_WIDTH,
  CUSTOM_REGION_LABELS,
  CustomInvitationLayout,
  CustomRegionBox,
  CustomRegionKey,
  DEFAULT_CUSTOM_INVITATION_LAYOUT,
  MIN_CUSTOM_QR_HEIGHT_PCT,
  MIN_CUSTOM_QR_WIDTH_PCT,
  normalizeCustomInvitationLayout,
} from "@/lib/templates";

interface CustomInvitationEditorProps {
  eventId: string;
  eventName: string;
  location: string;
  customBackgroundUrl: string | null;
  setCustomBackgroundUrl: (url: string | null) => void;
  customLayout: CustomInvitationLayout;
  setCustomLayout: React.Dispatch<React.SetStateAction<CustomInvitationLayout>>;
  disabled?: boolean;
}

const REGION_ORDER: CustomRegionKey[] = [
  "fullName",
  "agencyName",
  "ticketCode",
  "eventDateTime",
  "avatar",
  "qrCode",
];

const REGION_BADGE_COLORS: Record<CustomRegionKey, string> = {
  fullName: "#0A2969",
  agencyName: "#0284C7",
  ticketCode: "#7C3AED",
  eventDateTime: "#0D9488",
  avatar: "#D97706",
  qrCode: "#059669",
};

type DragMode = "move" | "resize";

export function CustomInvitationEditor({
  eventId,
  eventName,
  location,
  customBackgroundUrl,
  setCustomBackgroundUrl,
  customLayout,
  setCustomLayout,
  disabled = false,
}: CustomInvitationEditorProps) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [activeKey, setActiveKey] = useState<CustomRegionKey>("fullName");
  const [uploadingBg, setUploadingBg] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [previewSampleInfo, setPreviewSampleInfo] = useState<{
    sampleName: string;
    ticketCode: string;
  } | null>(null);

  const dragRef = useRef<{
    key: CustomRegionKey;
    mode: DragMode;
    startClientX: number;
    startClientY: number;
    initialBox: CustomRegionBox;
    canvasWidth: number;
    canvasHeight: number;
  } | null>(null);

  function updateRegion(key: CustomRegionKey, patch: Partial<CustomRegionBox>) {
    setCustomLayout((prev) =>
      normalizeCustomInvitationLayout({
        ...prev,
        [key]: {
          ...prev[key],
          ...patch,
        },
      })
    );
  }

  async function handleUploadBackground(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || disabled) return;
    setUploadError(null);

    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.");
      return;
    }

    try {
      setUploadingBg(true);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("eventId", eventId);

      const res = await fetch("/api/uploads/avatar", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      const uploadedUrl = data.avatarUrl || data.url;
      if (!res.ok || !uploadedUrl) {
        throw new Error(data.error?.message || "Không tải lên được hình nền");
      }
      setCustomBackgroundUrl(uploadedUrl);
    } catch (err: any) {
      setUploadError(err.message || "Lỗi tải hình nền");
    } finally {
      setUploadingBg(false);
      e.target.value = "";
    }
  }

  function handlePointerDown(
    e: React.PointerEvent,
    key: CustomRegionKey,
    mode: DragMode
  ) {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    setActiveKey(key);

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      key,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialBox: { ...customLayout[key] },
      canvasWidth: rect.width,
      canvasHeight: rect.height,
    };
  }

  function handlePointerMove(e: React.PointerEvent) {
    const drag = dragRef.current;
    if (!drag || disabled) return;

    const dxPct = ((e.clientX - drag.startClientX) / drag.canvasWidth) * 100;
    const dyPct = ((e.clientY - drag.startClientY) / drag.canvasHeight) * 100;

    if (drag.mode === "move") {
      updateRegion(drag.key, {
        x: Number((drag.initialBox.x + dxPct).toFixed(1)),
        y: Number((drag.initialBox.y + dyPct).toFixed(1)),
      });
    } else {
      updateRegion(drag.key, {
        width: Number((drag.initialBox.width + dxPct).toFixed(1)),
        height: Number((drag.initialBox.height + dyPct).toFixed(1)),
      });
    }
  }

  function handlePointerUp() {
    dragRef.current = null;
  }

  async function handleServerPreview() {
    try {
      setPreviewBusy(true);
      setPreviewError(null);
      const res = await fetch("/api/admin/invitation-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          eventName,
          location,
          invitationConfig: {
            templateMode: "CUSTOM_IMAGE",
            customBackgroundUrl,
            customLayout,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.imageDataUrl) {
        throw new Error(data.error?.message || "Không tạo được ảnh xem thử");
      }
      setPreviewImageUrl(data.imageDataUrl);
      setPreviewSampleInfo({
        sampleName: data.sampleName,
        ticketCode: data.ticketCode,
      });
    } catch (err: any) {
      setPreviewError(err.message || "Lỗi tạo ảnh xem thử");
    } finally {
      setPreviewBusy(false);
    }
  }

  const activeBox = customLayout[activeKey];
  const isQr = activeKey === "qrCode";

  return (
    <div className="rounded-2xl border border-blue-200 bg-slate-50/70 p-4 md:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Trình chỉnh tọa độ thiệp thiết kế sẵn (1080 × 1350 px)
          </h3>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Tải hình nền đúng tỉ lệ 1080×1350 hoặc dùng khung trắng có sẵn để sắp xếp vị trí trước.
            Kéo-thả khung hoặc nhập số tay theo % kích thước hình.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label
            className={`px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 ${
              disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
            }`}
          >
            {uploadingBg ? "Đang tải hình..." : "🖼️ Tải hình thiết kế sẵn"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              disabled={disabled || uploadingBg}
              onChange={handleUploadBackground}
            />
          </label>

          {customBackgroundUrl && !disabled && (
            <button
              type="button"
              onClick={() => setCustomBackgroundUrl(null)}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Dùng khung trắng
            </button>
          )}

          <button
            type="button"
            disabled={previewBusy}
            onClick={handleServerPreview}
            className="px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: "#0A2969" }}
          >
            {previewBusy ? "Đang render mẫu..." : "👁️ Xem thử (tên dài nhất)"}
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
          {uploadError}
        </div>
      )}

      {previewError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
          {previewError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Interactive 4:5 (1080x1350) Drag-and-Drop Canvas */}
        <div className="lg:col-span-7 flex flex-col items-center">
          <div
            ref={canvasRef}
            data-testid="custom-invitation-canvas"
            className="relative w-full max-w-[420px] aspect-[4/5] rounded-xl border-2 border-slate-300 bg-white shadow-sm overflow-hidden select-none touch-none"
            style={{
              backgroundImage: customBackgroundUrl
                ? `url(${customBackgroundUrl})`
                : "linear-gradient(to right, rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.12) 1px, transparent 1px)",
              backgroundSize: customBackgroundUrl ? "cover" : "10% 10%",
              backgroundPosition: "center",
            }}
          >
            {!customBackgroundUrl && (
              <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-slate-100/90 text-[10px] font-semibold text-slate-500 pointer-events-none">
                Khung trắng 1080 × 1350
              </div>
            )}

            {REGION_ORDER.map((key) => {
              const box = customLayout[key];
              if (box.enabled === false) return null;
              const isSelected = activeKey === key;
              const color = REGION_BADGE_COLORS[key];

              return (
                <div
                  key={key}
                  data-testid={`custom-region-${key}`}
                  onPointerDown={(e) => handlePointerDown(e, key, "move")}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{
                    left: `${box.x}%`,
                    top: `${box.y}%`,
                    width: `${box.width}%`,
                    height: `${box.height}%`,
                    borderColor: color,
                    backgroundColor: isSelected
                      ? "rgba(255, 255, 255, 0.88)"
                      : "rgba(255, 255, 255, 0.72)",
                  }}
                  className={`absolute border-2 rounded-md flex items-center justify-center p-1 text-center transition-shadow ${
                    disabled ? "cursor-default" : "cursor-move"
                  } ${isSelected ? "ring-2 ring-blue-500 z-20 shadow-md" : "z-10"}`}
                >
                  <span
                    className="text-[10px] font-bold leading-tight truncate px-1"
                    style={{ color: box.color || color }}
                  >
                    {key === "qrCode" ? "QR ≥300px" : CUSTOM_REGION_LABELS[key]}
                  </span>

                  {!disabled && (
                    <div
                      onPointerDown={(e) => handlePointerDown(e, key, "resize")}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      title="Kéo để đổi kích thước"
                      style={{ backgroundColor: color }}
                      className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full border-2 border-white cursor-nwse-resize shadow"
                    />
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            Tỉ lệ chuẩn 1080 × 1350 px • QR luôn được giữ tối thiểu 300 × 300 px trên nền trắng
          </div>
        </div>

        {/* Right: Manual Coordinates & Region Controls */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div>
            <div className="text-xs font-bold text-slate-800 mb-2">
              Chọn vùng động để chỉnh (% kích thước hình)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {REGION_ORDER.map((key) => {
                const isSelected = activeKey === key;
                const enabled = customLayout[key].enabled !== false;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveKey(key)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-left border flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? "border-blue-800 bg-blue-50 text-blue-950"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="truncate">{CUSTOM_REGION_LABELS[key]}</span>
                    {!enabled && <span className="text-[9px] text-slate-400">(Ẩn)</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                {CUSTOM_REGION_LABELS[activeKey]}
              </span>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={activeBox.enabled !== false}
                  onChange={(e) => updateRegion(activeKey, { enabled: e.target.checked })}
                />
                <span>Hiển thị</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                  Tọa độ X (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  disabled={disabled}
                  value={activeBox.x}
                  onChange={(e) => updateRegion(activeKey, { x: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                  Tọa độ Y (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  disabled={disabled}
                  value={activeBox.y}
                  onChange={(e) => updateRegion(activeKey, { y: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                  Rộng (%) {isQr ? `— tối thiểu ${MIN_CUSTOM_QR_WIDTH_PCT}%` : ""}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={isQr ? MIN_CUSTOM_QR_WIDTH_PCT : 5}
                  max={100}
                  disabled={disabled}
                  value={activeBox.width}
                  onChange={(e) => updateRegion(activeKey, { width: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                  Cao (%) {isQr ? `— tối thiểu ${MIN_CUSTOM_QR_HEIGHT_PCT}%` : ""}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={isQr ? MIN_CUSTOM_QR_HEIGHT_PCT : 3}
                  max={100}
                  disabled={disabled}
                  value={activeBox.height}
                  onChange={(e) => updateRegion(activeKey, { height: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>

            <div className="text-[10px] text-slate-500">
              Quy đổi thực tế: X={Math.round((activeBox.x / 100) * CUSTOM_CARD_WIDTH)}px, Y=
              {Math.round((activeBox.y / 100) * CUSTOM_CARD_HEIGHT)}px, Rộng=
              {Math.round((activeBox.width / 100) * CUSTOM_CARD_WIDTH)}px, Cao=
              {Math.round((activeBox.height / 100) * CUSTOM_CARD_HEIGHT)}px
            </div>

            {activeKey !== "avatar" && activeKey !== "qrCode" && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                    Màu chữ
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      disabled={disabled}
                      value={activeBox.color || "#0A2969"}
                      onChange={(e) => updateRegion(activeKey, { color: e.target.value })}
                      className="w-8 h-7 rounded border border-slate-200 cursor-pointer"
                    />
                    <input
                      type="text"
                      disabled={disabled}
                      value={activeBox.color || "#0A2969"}
                      onChange={(e) => updateRegion(activeKey, { color: e.target.value })}
                      className="flex-1 px-2 py-1 text-[11px] rounded border border-slate-200 font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                    Căn lề
                  </label>
                  <select
                    disabled={disabled}
                    value={activeBox.align || "center"}
                    onChange={(e) =>
                      updateRegion(activeKey, {
                        align: e.target.value as "left" | "center" | "right",
                      })
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="left">Trái</option>
                    <option value="center">Giữa</option>
                    <option value="right">Phải</option>
                  </select>
                </div>
              </div>
            )}

            {!disabled && (
              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => setCustomLayout({ ...DEFAULT_CUSTOM_INVITATION_LAYOUT })}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Đặt lại tọa độ mặc định
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Server-rendered Preview Modal (1080x1350 with longest sample name + real scannable QR) */}
      {previewImageUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Xem thử thiệp thật (1080 × 1350 px)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Tên mẫu dài: {previewSampleInfo?.sampleName} • Mã: {previewSampleInfo?.ticketCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Đóng ✕
              </button>
            </div>

            <div className="flex justify-center bg-slate-100 rounded-xl p-3">
              <img
                src={previewImageUrl}
                alt="Xem thử thiệp mời"
                className="w-full max-w-[340px] rounded-lg shadow border border-slate-200"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-600">
              <span>Kiểm tra không tràn chữ và dùng camera điện thoại quét thử mã QR trên ảnh.</span>
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                style={{ backgroundColor: "#0A2969" }}
              >
                Đã kiểm tra
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
