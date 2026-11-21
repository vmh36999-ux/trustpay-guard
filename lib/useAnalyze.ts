"use client";
import { useState } from "react";
import type { Analysis } from "@/lib/ai/schema";

export function useAnalyze<T extends object = object>(endpoint: string) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<({ result: Analysis; aiFailed?: boolean } & T) | null>(null);

  async function run(body: unknown) {
    setLoading(true); setError(null); setData(null);
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Có lỗi xảy ra");
      setData(j);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return { loading, error, data, run };
}
