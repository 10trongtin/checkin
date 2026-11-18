"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatVietnamTimestamp } from "@/lib/format/datetime";
import { TotpSettingsCard } from "./totp-settings-card";

interface ProfileUser {
  userId: string;
  tenantId: string | null;
  role: string;
  name: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  mustChangePassword: boolean;
  passwordChangedAt: string | null;
  passwordAgeDays: number | null;
  passwordExpiryWarning: boolean;
  passwordRemindDays: number;
  lastLoginAt: string | null;
  totpEnabled?: boolean;
  totpStatus?: {
    totpEnabled: boolean;
    requiresSetupImmediately: boolean;
    inGracePeriod: boolean;
    graceEndsAt: string | null;
  } | null;
  sessionId: string | null;
}

interface SessionItem {
  id: string;
  userAgent: string | null;
  ip: string | null;
  lastActiveAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Quản trị hệ thống",
  ADMIN: "Quản trị viên",
  EVENT_MANAGER: "Quản lý sự kiện (BTC)",
  RECEPTIONIST: "Lễ tân",
  VIEWER: "Xem báo cáo",
};

function summarizeDevice(userAgent: string | null): string {
  if (!userAgent) return "Trình duyệt không xác định";
  const ua = userAgent.toLowerCase();
  const os = ua.includes("windows")
    ? "Windows"
    : ua.includes("mac os")
      ? "macOS"
      : ua.includes("iphone") || ua.includes("ipad")
        ? "iOS"
        : ua.includes("android")
          ? "Android"
          : ua.includes("linux")
            ? "Linux"
            : "Thiết bị khác";

  const browser = ua.includes("edg")
    ? "Edge"
    : ua.includes("chrome")
      ? "Chrome"
      : ua.includes("safari")
        ? "Safari"
        : ua.includes("firefox")
          ? "Firefox"
          : "Trình duyệt web";

  return `${browser} trên ${os}`;
}

export function ProfilePanel({ backHref = "/admin/events" }: { backHref?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const forceChangeParam = searchParams.get("forceChangePassword") === "1";

  const [user, setUser] = useState<ProfileUser | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const [meRes, sessRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/auth/sessions"),
      ]);

      const meJson = await meRes.json();
      if (!meRes.ok) {
        if (meRes.status === 401) {
          router.push("/login");
          return;
        }
        throw new Error(meJson.error?.message || "Không thể tải hồ sơ cá nhân");
      }

      const u: ProfileUser = meJson.user;
      setUser(u);
      setName(u.name || "");
      setPhone(u.phone || "");
      setAvatarUrl(u.avatarUrl || "");

      if (sessRes.ok) {
        const sessJson = await sessRes.json();
        setSessions(sessJson.sessions || []);
      }
    } catch (err: any) {
      setLoadError(err.message || "Lỗi tải dữ liệu cá nhân");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setProfileNotice(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/uploads/avatar", { method: "POST", body: formData });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không tải lên được ảnh đại diện.");
      }
      setAvatarUrl(json.avatarUrl);
      setProfileNotice({ ok: true, message: "Đã tải ảnh lên. Bấm Lưu thay đổi để áp dụng." });
    } catch (err: any) {
      setProfileNotice({ ok: false, message: err.message || "Lỗi tải ảnh" });
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice(null);

    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          avatarUrl: avatarUrl.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể cập nhật thông tin.");
      }
      setUser(json.user);
      setProfileNotice({ ok: true, message: "Đã lưu thông tin cá nhân." });
      router.refresh();
    } catch (err: any) {
      setProfileNotice({ ok: false, message: err.message || "Lỗi cập nhật thông tin." });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordNotice(null);

    if (newPassword !== newPasswordConfirm) {
      setPasswordNotice({ ok: false, message: "Hai lần nhập mật khẩu mới không khớp." });
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          newPasswordConfirm,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 429) {
          router.push("/login");
          return;
        }
        throw new Error(json.error?.message || "Không thể đổi mật khẩu.");
      }

      setCurrentPassword("");
      setNewPassword("");
      setNewPasswordConfirm("");
      setPasswordNotice({
        ok: true,
        message: json.message || "Đổi mật khẩu thành công.",
      });
      await loadData();
    } catch (err: any) {
      setPasswordNotice({ ok: false, message: err.message || "Lỗi đổi mật khẩu." });
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleRevokeSession(payload: {
    sessionId?: string;
    allOthers?: boolean;
    all?: boolean;
  }) {
    setSessionNotice(null);
    setRevokingId(payload.sessionId || (payload.all ? "ALL" : "OTHERS"));
    try {
      const res = await fetch("/api/auth/sessions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Không thể đăng xuất phiên.");
      }
      if (payload.all) {
        router.push("/login");
        router.refresh();
        return;
      }
      setSessionNotice({
        ok: true,
        message: payload.allOthers
          ? `Đã đăng xuất khỏi ${json.revokedCount ?? 0} thiết bị khác.`
          : "Đã đăng xuất thiết bị đã chọn.",
      });
      await loadData();
    } catch (err: any) {
      setSessionNotice({ ok: false, message: err.message || "Lỗi thu hồi phiên." });
    } finally {
      setRevokingId(null);
    }
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-slate-500">
        Đang tải hồ sơ cá nhân…
      </div>
    );
  }

  if (loadError || !user) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {loadError || "Không tìm thấy thông tin người dùng."}
        </div>
      </div>
    );
  }

  const effectiveBack = user.role === "SUPER_ADMIN" ? "/super" : backHref;
  const mustChange = user.mustChangePassword || forceChangeParam;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tài khoản cá nhân &amp; Bảo mật
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Cập nhật thông tin liên hệ, đổi mật khẩu và quản lý các thiết bị đang đăng nhập.
          </p>
        </div>
        {!user.mustChangePassword && (
          <Link
            href={effectiveBack}
            prefetch={false}
            className="inline-flex items-center px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ← Quay lại làm việc
          </Link>
        )}
      </div>

      {mustChange && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-sm font-medium"
        >
          Tài khoản đang được yêu cầu đặt lại mật khẩu. Vui lòng đổi mật khẩu bên dưới trước khi tiếp tục thao tác trong hệ thống.
        </div>
      )}

      {!mustChange && user.passwordExpiryWarning && (
        <div
          role="status"
          className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium"
        >
          Nên đổi mật khẩu: mật khẩu hiện tại đã sử dụng {user.passwordAgeDays} ngày (khuyến nghị đổi mỗi {user.passwordRemindDays} ngày).
        </div>
      )}

      {/* Block 1: Personal Info */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Thông tin cá nhân</h2>
            <p className="text-xs text-slate-500">
              Email đăng nhập và vai trò chỉ do Quản trị viên thay đổi.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
            {ROLE_LABELS[user.role] || user.role}
          </span>
        </div>

        {profileNotice && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border ${
              profileNotice.ok
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {profileNotice.message}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="flex items-center gap-4">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt={name || user.name}
                className="w-16 h-16 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center text-white font-bold text-lg"
                style={{ backgroundColor: "#0A2969" }}
              >
                {(name || user.name || "U").slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="space-y-1">
              <label className="inline-flex items-center px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                {uploadingAvatar ? "Đang tải ảnh…" : "Đổi ảnh đại diện"}
              </label>
              <p className="text-[11px] text-slate-400">JPG, PNG hoặc WEBP.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Họ và tên <span className="text-rose-500">*</span>
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div>
              <label htmlFor="profile-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                Số điện thoại liên hệ
              </label>
              <input
                id="profile-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0901234567"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email đăng nhập (chỉ đọc)
              </label>
              <input
                type="email"
                disabled
                value={user.email}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lần đăng nhập gần nhất
              </label>
              <input
                type="text"
                disabled
                value={user.lastLoginAt ? formatVietnamTimestamp(user.lastLoginAt) : "Chưa ghi nhận"}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              {savingProfile ? "Đang lưu…" : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>

      {/* Block 2: Change Password */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">Đổi mật khẩu</h2>
          <p className="text-xs text-slate-500">
            Tối thiểu 10 ký tự gồm chữ hoa, chữ thường và chữ số. Đổi xong các thiết bị khác sẽ bị đăng xuất.
          </p>
        </div>

        {passwordNotice && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border ${
              passwordNotice.ok
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {passwordNotice.message}
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="pw-current" className="block text-xs font-semibold text-slate-700 mb-1">
                Mật khẩu hiện tại <span className="text-rose-500">*</span>
              </label>
              <input
                id="pw-current"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div>
              <label htmlFor="pw-new" className="block text-xs font-semibold text-slate-700 mb-1">
                Mật khẩu mới <span className="text-rose-500">*</span>
              </label>
              <input
                id="pw-new"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div>
              <label htmlFor="pw-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
                Nhập lại mật khẩu mới <span className="text-rose-500">*</span>
              </label>
              <input
                id="pw-confirm"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={newPasswordConfirm}
                onChange={(e) => setNewPasswordConfirm(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPassword}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs hover:opacity-95 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: "#0A2969" }}
            >
              {savingPassword ? "Đang cập nhật…" : "Đổi mật khẩu"}
            </button>
          </div>
        </form>
      </div>

      {/* Block 3: Active Sessions (§11.2, API #36) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Phiên đăng nhập đang hoạt động</h2>
            <p className="text-xs text-slate-500">
              Theo dõi các trình duyệt/thiết bị đang mở tài khoản của bạn.
            </p>
          </div>
          {sessions.length > 0 && (
            <div className="flex items-center gap-2">
              {sessions.some((s) => !s.isCurrent) && (
                <button
                  type="button"
                  disabled={revokingId !== null}
                  onClick={() => handleRevokeSession({ allOthers: true })}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đăng xuất thiết bị khác
                </button>
              )}
              <button
                type="button"
                disabled={revokingId !== null}
                onClick={() => handleRevokeSession({ all: true })}
                className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                Đăng xuất tất cả thiết bị
              </button>
            </div>
          )}
        </div>

        {sessionNotice && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border ${
              sessionNotice.ok
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {sessionNotice.message}
          </div>
        )}

        {sessions.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Chưa ghi nhận phiên đăng nhập nào trên thiết bị mới.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {sessions.map((s, idx) => {
              const deviceLabel = summarizeDevice(s.userAgent);
              return (
              <div
                key={s.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {deviceLabel}
                    </span>
                    {s.isCurrent && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                        Thiết bị này
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    IP: {s.ip || "—"} • Hoạt động cuối: {formatVietnamTimestamp(s.lastActiveAt)}
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    disabled={revokingId === s.id}
                    onClick={() => handleRevokeSession({ sessionId: s.id })}
                    aria-label={`Đăng xuất ${deviceLabel} (IP ${s.ip || "không rõ"})`}
                    title={`Đăng xuất ${deviceLabel} (IP ${s.ip || "không rõ"})`}
                    className="self-start sm:self-auto px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {revokingId === s.id ? "Đang xử lý…" : `Đăng xuất thiết bị #${idx + 1}`}
                  </button>
                )}
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Block 2b: 2FA (TOTP) (§28.4) */}
      {(user.role === "SUPER_ADMIN" || user.role === "ADMIN") && (
        <TotpSettingsCard
          role={user.role}
          initialEnabled={Boolean(user.totpEnabled)}
          requiresSetupImmediately={user.totpStatus?.requiresSetupImmediately}
          inGracePeriod={user.totpStatus?.inGracePeriod}
          graceEndsAt={user.totpStatus?.graceEndsAt}
          onStatusChanged={(next) => {
            setUser((prev) => (prev ? { ...prev, totpEnabled: next } : prev));
          }}
        />
      )}
    </div>
  );
}
