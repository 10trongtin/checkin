"use client";

import React, { useCallback, useEffect, useState } from "react";

export function SystemTemplatesSection({
  onFeedback,
}: {
  onFeedback: (fb: { type: "ok" | "err"; message: string }) => void;
}) {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [headerBadge, setHeaderBadge] = useState("THƯ MỜI THAM DỰ");

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/super/templates");
      const json = await res.json();
      if (res.ok) setTemplates(json.templates || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/super/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key,
          name,
          layout: { headerBadge },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Không thể tạo mẫu thiệp");
      setKey("");
      setName("");
      onFeedback({ type: "ok", message: `Đã thêm mẫu thiệp ${json.template.key}.` });
      await loadTemplates();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  async function handleToggle(t: any) {
    try {
      const res = await fetch("/api/super/templates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: t.id, isActive: !t.isActive }),
      });
      if (!res.ok) throw new Error("Lỗi cập nhật mẫu thiệp");
      await loadTemplates();
    } catch (err: any) {
      onFeedback({ type: "err", message: err.message });
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 text-xs">
      <h2 className="text-base font-bold text-slate-900">
        5.6. Kho mẫu thiệp mời hệ thống (System Invitation Templates)
      </h2>

      <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Mã mẫu (kebab-case) *</label>
          <input
            type="text"
            required
            placeholder="vip-gala-gold"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className="w-full h-9 px-3 rounded-lg border border-slate-300"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Tên mẫu thiệp *</label>
          <input
            type="text"
            required
            placeholder="Gala VIP Ánh Kim"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full h-9 px-3 rounded-lg border border-slate-300"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Tiêu đề badge trên thiệp</label>
          <input
            type="text"
            value={headerBadge}
            onChange={(e) => setHeaderBadge(e.target.value)}
            className="w-full h-9 px-3 rounded-lg border border-slate-300"
          />
        </div>
        <button
          type="submit"
          className="h-9 px-4 rounded-xl text-white font-bold cursor-pointer"
          style={{ backgroundColor: "#0A2969" }}
        >
          + Thêm mẫu thiệp
        </button>
      </form>

      {loading ? (
        <div className="text-slate-500">Đang tải danh sách mẫu thiệp…</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {templates.map((t) => (
            <div key={t.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-900">{t.name}</div>
                <div className="text-[11px] text-slate-500">
                  <code>{t.key}</code>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggle(t)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  t.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                }`}
              >
                {t.isActive ? "Đang bật" : "Đã ẩn"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
