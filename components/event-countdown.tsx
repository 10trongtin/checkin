"use client";

import React, { useState, useEffect } from "react";

interface EventCountdownProps {
  startsAt: string;
  primaryColor?: string;
  secondaryColor?: string;
}

interface RemainingTime {
  expired: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function calculateRemaining(targetMs: number): RemainingTime {
  const diff = targetMs - Date.now();
  if (Number.isNaN(targetMs) || diff <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { expired: false, days, hours, minutes, seconds };
}

export function EventCountdown({
  startsAt,
  primaryColor = "#0A2969",
  secondaryColor = "#00D2D3",
}: EventCountdownProps) {
  const targetMs = new Date(startsAt).getTime();
  const [remaining, setRemaining] = useState<RemainingTime | null>(null);

  useEffect(() => {
    setRemaining(calculateRemaining(targetMs));
    const timer = setInterval(() => {
      setRemaining(calculateRemaining(targetMs));
    }, 1000);
    return () => clearInterval(timer);
  }, [targetMs]);

  if (!remaining) {
    return (
      <div className="grid grid-cols-4 gap-2 sm:gap-4 max-w-md mx-auto">
        {["Ngày", "Giờ", "Phút", "Giây"].map((label) => (
          <div
            key={label}
            className="rounded-xl p-2.5 sm:p-3 text-center border border-slate-200 bg-slate-50"
          >
            <div className="text-xl sm:text-2xl font-black" style={{ color: primaryColor }}>
              --
            </div>
            <div className="text-[11px] font-semibold text-slate-500 mt-0.5">{label}</div>
          </div>
        ))}
      </div>
    );
  }

  if (remaining.expired) {
    return (
      <div
        className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold text-white"
        style={{ backgroundColor: primaryColor }}
      >
        <span
          className="w-2.5 h-2.5 rounded-full animate-pulse"
          style={{ backgroundColor: secondaryColor }}
        />
        <span>Sự kiện đang diễn ra</span>
      </div>
    );
  }

  const units = [
    { value: remaining.days, label: "Ngày" },
    { value: remaining.hours, label: "Giờ" },
    { value: remaining.minutes, label: "Phút" },
    { value: remaining.seconds, label: "Giây" },
  ];

  return (
    <div className="grid grid-cols-4 gap-2 sm:gap-4 max-w-md mx-auto">
      {units.map((u) => (
        <div
          key={u.label}
          className="rounded-xl p-2.5 sm:p-3 text-center border border-slate-200 bg-slate-50"
        >
          <div
            className="text-xl sm:text-2xl font-black tabular-nums"
            style={{ color: primaryColor }}
          >
            {String(u.value).padStart(2, "0")}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 mt-0.5">{u.label}</div>
        </div>
      ))}
    </div>
  );
}
