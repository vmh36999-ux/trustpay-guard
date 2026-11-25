
"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/browser";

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

  // Theo dõi session khi mở trang và khi trạng thái Auth thay đổi.
  useEffect(() => {
    const supabase = supabaseBrowser();
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;

      setSession(nextSession);
      setAuthReady(true);
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;

        if (error) {
          setMsg("Không thể kiểm tra phiên đăng nhập.");
        }

        setSession(data.session);
        setAuthReady(true);
      })
      .catch(() => {
        if (!active) return;

        setAuthReady(true);
        setMsg("Không thể kết nối dịch vụ xác thực.");
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Xử lý đăng nhập hoặc đăng ký.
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
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
        });

        if (error) {
          setMsg(
            "Không thể đăng ký. Hãy kiểm tra email, mật khẩu và cấu hình Auth."
          );
          return;
        }

        setPassword("");
        setConfirmPassword("");

        if (data.session) {
          setMsg("Đăng ký thành công. Bạn đã được đăng nhập.");
        } else {
          setMsg(
            "Yêu cầu đăng ký đã được xử lý. Nếu cần xác nhận email, hãy kiểm tra hộp thư và thư mục Spam."
          );
        }

        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        if (/email not confirmed/i.test(error.message)) {
          setMsg("Email chưa được xác nhận. Hãy kiểm tra hộp thư.");
        } else {
          setMsg("Email hoặc mật khẩu không chính xác.");
        }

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

  // Chỉ đăng xuất khỏi phiên hiện tại trên trình duyệt này.
  async function logout() {
    setBusy(true);
    setMsg(null);

    try {
      const { error } = await supabaseBrowser().auth.signOut({
        scope: "local",
      });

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
    return <div className="space-y-4">Đang kiểm tra phiên đăng nhập...</div>;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">
        {session
          ? "Tài khoản của bạn"
          : mode === "login"
            ? "Đăng nhập"
            : "Tạo tài khoản"}
      </h1>

      {session ? (
        <div className="space-y-4">
          <p>
            Bạn đang đăng nhập bằng email:
            <strong className="ml-1">{session.user.email}</strong>
          </p>

          <button
            type="button"
            className="btn-primary w-full"
            onClick={logout}
            disabled={busy}
          >
            {busy ? "Đang xử lý..." : "Đăng xuất"}
          </button>
        </div>
      ) : (
        <>
          <div className="flex gap-4 border-b pb-2">
            <button
              type="button"
              onClick={() => changeMode("login")}
              className={
                mode === "login"
                  ? "font-semibold text-blue-700"
                  : "text-slate-500"
              }
              disabled={busy}
            >
              Đăng nhập
            </button>

            <button
              type="button"
              onClick={() => changeMode("register")}
              className={
                mode === "register"
                  ? "font-semibold text-blue-700"
                  : "text-slate-500"
              }
              disabled={busy}
            >
              Đăng ký
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              className="input"
              type="email"
              placeholder="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <input
              className="input"
              type="password"
              placeholder="Mật khẩu"
              autoComplete={
                mode === "register" ? "new-password" : "current-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={mode === "register" ? 8 : undefined}
              required
            />

            {mode === "register" && (
              <input
                className="input"
                type="password"
                placeholder="Nhập lại mật khẩu"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8}
                required
              />
            )}

            <button
              type="submit"
              className="btn-primary w-full"
              disabled={busy}
            >
              {busy
                ? "Đang xử lý..."
                : mode === "login"
                  ? "Đăng nhập"
                  : "Tạo tài khoản"}
            </button>
          </form>
        </>
      )}

      {msg && (
        <p className="text-sm text-slate-700" role="status" aria-live="polite">
          {msg}
        </p>
      )}
    </div>
  );
}
