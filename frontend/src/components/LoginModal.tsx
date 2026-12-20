import React, { useState } from "react";
import { Lock, LogIn, ShieldCheck, User as UserIcon } from "lucide-react";
import { api, setAuthToken } from "../api";
import { useI18n } from "../i18n";
import type { UserPublic } from "../types";

interface LoginModalProps {
  onSuccess: (user: UserPublic) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ onSuccess }) => {
  const { t } = useI18n();
  const [username, setUsername] = useState("operator");
  const [password, setPassword] = useState("Operator@123");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(username, password);
      setAuthToken(res.access_token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("loginFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h2 id="login-title" className="text-lg font-bold text-slate-900">
              {t("loginTitle")}
            </h2>
            <p className="text-xs text-slate-500">{t("loginSubtitle")}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-username" className="mb-1 block text-xs font-semibold text-slate-700">
              {t("username")}
            </label>
            <div className="relative">
              <UserIcon className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1 block text-xs font-semibold text-slate-700">
              {t("password")}
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            {busy ? t("signingIn") : t("signIn")}
          </button>
        </form>

        <div className="mt-4 border-t border-slate-100 pt-3">
          <div className="mb-2 text-[11px] font-medium text-slate-500">{t("demoRolesHint")}</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setUsername("operator");
                setPassword("Operator@123");
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Operator (Demo)
            </button>
            <button
              type="button"
              onClick={() => {
                setUsername("admin");
                setPassword("Admin@123");
              }}
              className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
            >
              Admin (Demo)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
