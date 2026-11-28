"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/browser";
import PageHeader from "@/components/PageHeader";

type AuthMode = "login" | "register";

export default function LoginPage() {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const supabase = supabaseBrowser();
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setAuthReady(true);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setMsg("Không thể kiểm tra phiên đăng nhập.");
      setSession(data.session);
      setAuthReady(true);
    }).catch(() => {
      if (!active) return;
      setAuthReady(true);
      setMsg("Không thể kết nối dịch vụ xác thực.");
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMsg(null);
    const normalizedEmail = email.trim().toLowerCase();

    if (mode === "register") {
      if (password.length < 8) {
        setMsg("Mật khẩu phải có ít nhất 8 ký tự.");
        return;
      }
      if (password !== confirmPassword) {
        setMsg("Mật khẩu xác nhận không khớp.");
        return;
      }
    }

    setBusy(true);
    try {
      const supabase = supabaseBrowser();
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({ email: normalizedEmail, password });
        if (error) {
          setMsg("Không thể đăng ký. Hãy kiểm tra email, mật khẩu và cấu hình Auth.");
          return;
        }
        setPassword("");
        setConfirmPassword("");
        setMsg(data.session
          ? "Đăng ký thành công. Bạn đã được đăng nhập."
          : "Yêu cầu đăng ký đã được xử lý. Nếu cần xác nhận email, hãy kiểm tra hộp thư và thư mục Spam.");
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
      if (error) {
        setMsg(/email not confirmed/i.test(error.message)
          ? "Email chưa được xác nhận. Hãy kiểm tra hộp thư."
          : "Email hoặc mật khẩu không chính xác.");
        return;
      }
      setPassword("");
      setMsg("Đăng nhập thành công.");
    } catch {
      setMsg("Không thể kết nối dịch vụ xác thực. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setMsg(null);
    try {
      const { error } = await supabaseBrowser().auth.signOut({ scope: "local" });
      if (error) {
        setMsg("Đăng xuất thất bại. Vui lòng thử lại.");
        return;
      }
      setSession(null);
      setPassword("");
      setConfirmPassword("");
      setMsg("Bạn đã đăng xuất thành công.");
    } catch {
      setMsg("Không thể thực hiện đăng xuất.");
    } finally {
      setBusy(false);
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setMsg(null);
    setPassword("");
    setConfirmPassword("");
  }

  if (!authReady) {
    return (
      <div className="page-shell page-shell-narrow">
        <div className="card" role="status" aria-live="polite">Đang kiểm tra phiên đăng nhập…</div>
      </div>
    );
  }

  return (
    <div className="page-shell page-shell-narrow">
      <PageHeader
        eyebrow="TÀI KHOẢN"
        title={session ? "Tài khoản của bạn" : mode === "login" ? "Đăng nhập TrustPay Guard" : "Tạo tài khoản"}
        description={session ? "Quản lý phiên đăng nhập trên thiết bị này." : "Đăng nhập hoặc tạo tài khoản để sử dụng các chức năng cần xác thực."}
      />

      <section className="card space-y-5">
        {session ? (
          <>
            <div className="alert alert-success">
              <p className="font-bold">Bạn đã đăng nhập</p>
              <p className="mt-1 break-all">{session.user.email}</p>
            </div>
            <button type="button" className="btn-primary w-full" onClick={logout} disabled={busy}>
              {busy ? "Đang xử lý…" : "Đăng xuất khỏi thiết bị này"}
            </button>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1" role="group" aria-label="Chọn hình thức tài khoản">
              <button type="button" aria-pressed={mode === "login"} onClick={() => changeMode("login")} disabled={busy} className={`min-h-[48px] rounded-lg px-3 font-semibold ${mode === "login" ? "bg-white text-blue-800 shadow-sm" : "text-slate-600"}`}>
                Đăng nhập
              </button>
              <button type="button" aria-pressed={mode === "register"} onClick={() => changeMode("register")} disabled={busy} className={`min-h-[48px] rounded-lg px-3 font-semibold ${mode === "register" ? "bg-white text-blue-800 shadow-sm" : "text-slate-600"}`}>
                Đăng ký
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="auth-email" className="field-label">Email</label>
                <input id="auth-email" className="input" type="email" placeholder="name@example.com" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="auth-password" className="field-label">Mật khẩu</label>
                <input id="auth-password" className="input" type="password" placeholder="Nhập mật khẩu" autoComplete={mode === "register" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} minLength={mode === "register" ? 8 : undefined} required />
                {mode === "register" && <p className="helper-text">Mật khẩu cần ít nhất 8 ký tự.</p>}
              </div>
              {mode === "register" && (
                <div>
                  <label htmlFor="auth-confirm-password" className="field-label">Nhập lại mật khẩu</label>
                  <input id="auth-confirm-password" className="input" type="password" placeholder="Nhập lại mật khẩu" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} required />
                </div>
              )}
              <button type="submit" className="btn-primary w-full" disabled={busy}>
                {busy ? "Đang xử lý…" : mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
              </button>
            </form>
          </>
        )}

        {msg && <p className="alert alert-info" role="status" aria-live="polite">{msg}</p>}
      </section>
    </div>
  );
}
