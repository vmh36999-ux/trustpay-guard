"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function login() {
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    setMsg(error ? "Sai email hoặc mật khẩu" : "Đăng nhập thành công ✔");
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Đăng nhập</h1>
      <input className="input" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="input" type="password" placeholder="Mật khẩu" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="btn-primary w-full" onClick={login}>Đăng nhập</button>
      {msg && <p>{msg}</p>}
      <p className="text-sm text-slate-500">TODO(P11): ghi tài khoản demo vào PDF hướng dẫn (user / seller / admin).</p>
    </div>
  );
}
