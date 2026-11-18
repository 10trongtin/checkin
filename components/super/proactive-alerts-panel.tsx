"use client";

import { useCallback, useEffect, useState } from "react";

export function ProactiveAlertsBell() {
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [unackCount, setUnackCount] = useState(0);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/super/alerts");
      if (res.ok) {
        const j = await res.json();
        setAlerts(j.data?.alerts || []);
        setUnackCount(j.data?.unacknowledgedCount || 0);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  async function handleAck(alertId: string) {
    const res = await fetch(`/api/super/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
      method: "POST",
    });
    if (res.ok) await loadAlerts();
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        title="Cảnh báo chủ động (§28.12)"
      >
        <span>Cảnh báo</span>
        {unackCount > 0 && (
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold text-white">
            {unackCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">
              Cảnh báo Chủ động ({unackCount} chưa xác nhận)
            </span>
            <button
              type="button"
              onClick={loadAlerts}
              className="text-[11px] font-semibold text-[#0A2969] hover:underline"
            >
              Làm mới
            </button>
          </div>
          {alerts.length === 0 ? (
            <p className="text-xs text-slate-500">Hệ thống ổn định, chưa có cảnh báo nào.</p>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-2">
              {alerts.map((a) => (
                <div
                  key={a.id}
                  className={`rounded-lg border p-2.5 text-xs ${
                    a.acknowledged
                      ? "border-slate-200 bg-slate-50 opacity-75"
                      : a.severity === "CRITICAL"
                        ? "border-rose-200 bg-rose-50"
                        : "border-amber-200 bg-amber-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{a.title}</span>
                    <span className="text-[10px] font-bold uppercase">{a.severity}</span>
                  </div>
                  <p className="mt-1 text-slate-700">{a.detail}</p>
                  {!a.acknowledged ? (
                    <button
                      type="button"
                      onClick={() => handleAck(a.id)}
                      className="mt-2 rounded bg-white border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      Xác nhận đã xem
                    </button>
                  ) : (
                    <div className="mt-1 text-[10px] text-emerald-700">✓ Đã xác nhận</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ProactiveAlertRulesPanel() {
  const [rules, setRules] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/super/alert-rules")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data?.rules) setRules(j.data.rules);
      })
      .catch(() => {});
  }, []);

  async function handleSave() {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/super/alert-rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rules: rules.map((r) => ({
            key: r.key,
            enabled: Boolean(r.enabled),
            threshold: Number(r.threshold) || 0,
            severity: r.severity,
          })),
        }),
      });
      if (res.ok) {
        const j = await res.json();
        setRules(j.data?.rules || rules);
        setMsg("Đã lưu cấu hình 7 quy tắc cảnh báo chủ động.");
      }
    } finally {
      setSaving(false);
    }
  }

  if (rules.length === 0) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Cảnh báo Chủ động — 7 Quy tắc &amp; Ngưỡng (§28.12)
          </h3>
          <p className="text-xs text-slate-500">
            Cron kiểm tra mỗi 15 phút và hiển thị trên chuông thông báo Super Admin.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="rounded-xl bg-[#0A2969] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {saving ? "Đang lưu..." : "Lưu quy tắc cảnh báo"}
        </button>
      </div>
      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          {msg}
        </div>
      )}
      <div className="space-y-2">
        {rules.map((r, idx) => (
          <div
            key={r.key}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs"
          >
            <label className="flex items-center gap-2 font-medium text-slate-900">
              <input
                type="checkbox"
                checked={Boolean(r.enabled)}
                onChange={(e) => {
                  const next = [...rules];
                  next[idx] = { ...r, enabled: e.target.checked };
                  setRules(next);
                }}
              />
              <span>{r.label}</span>
            </label>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Ngưỡng:</span>
              <input
                type="number"
                min={0}
                value={r.threshold}
                onChange={(e) => {
                  const next = [...rules];
                  next[idx] = { ...r, threshold: Number(e.target.value) };
                  setRules(next);
                }}
                className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs"
              />
              <span className="text-slate-500">{r.unit}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
