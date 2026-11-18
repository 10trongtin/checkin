"use client";

import React, { useState } from "react";

interface WizardExampleBarProps {
  hasExistingData: boolean;
  onApplyExample: () => void;
  disabled?: boolean;
  label?: string;
}

export function ExampleFieldBadge({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <span
      data-testid="example-field-tag"
      className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold uppercase tracking-wide align-middle"
    >
      Ví dụ
    </span>
  );
}

export function WizardExampleBanner({
  show,
  onClearExample,
  disabled = false,
}: {
  show: boolean;
  onClearExample: () => void;
  disabled?: boolean;
}) {
  if (!show) return null;
  return (
    <div
      data-testid="wizard-example-active-banner"
      role="status"
      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950"
    >
      <span className="font-semibold">
        Đang dùng dữ liệu ví dụ — sửa lại thành thông tin thật trước khi mở đăng ký
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={onClearExample}
        className="px-3 py-1 rounded-lg text-xs font-bold bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
      >
        Xoá dữ liệu ví dụ
      </button>
    </div>
  );
}

/**
 * Nút "Điền ví dụ sẵn" kèm xác nhận trước khi ghi đè dữ liệu đang có (§18.16).
 */
export function WizardExampleBar({
  hasExistingData,
  onApplyExample,
  disabled = false,
  label = "Điền ví dụ sẵn",
}: WizardExampleBarProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleClick = () => {
    if (disabled) return;
    if (hasExistingData) {
      setConfirmOpen(true);
      return;
    }
    onApplyExample();
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <span>✨</span>
          <span>{label}</span>
        </button>
      </div>

      {confirmOpen && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <span>
            Bước này đã có dữ liệu — điền ví dụ sẽ thay hết, bạn có chắc không?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setConfirmOpen(false);
                onApplyExample();
              }}
              className="px-3 py-1 rounded-lg font-bold text-white cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              Điền ví dụ
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="px-3 py-1 rounded-lg font-bold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              Giữ nguyên
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Dấu "?" giải thích gọn 1 câu cho trường khó hiểu (§18.16 — không mở trang tài liệu).
 */
export function FieldHelpButton({ text }: { text: string }) {
  const [open, setOpen] = useState(false);

  return (
    <span className="inline-flex flex-col items-start align-middle ml-1.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Giải thích thêm"
        title="Bấm để xem giải thích"
        className="w-4 h-4 rounded-full bg-slate-200 text-slate-700 hover:bg-slate-300 text-[10px] font-bold inline-flex items-center justify-center cursor-pointer"
      >
        ?
      </button>
      {open && (
        <span className="mt-1 block max-w-xs rounded-lg bg-slate-800 text-white text-[11px] font-normal px-2.5 py-1.5 shadow-sm leading-snug">
          {text}
        </span>
      )}
    </span>
  );
}
