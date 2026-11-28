
"use client";

import { useEffect, useRef, useState } from "react";

export default function SpeakButton({ text }: { text: string }) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;

      if (
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speak = () => {
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      setIsSpeaking(false);
      setStatusMessage(
        "Trình duyệt hiện không hỗ trợ chức năng đọc văn bản."
      );
      return;
    }

    const synthesis = window.speechSynthesis;

    // Nhấn lần nữa để dừng đọc
    if (isSpeaking) {
      requestIdRef.current += 1;
      synthesis.cancel();

      setIsSpeaking(false);
      setStatusMessage("Đã dừng đọc kết quả.");
      return;
    }

    const content = text.trim();

    if (!content) {
      setStatusMessage("Không có nội dung để đọc.");
      return;
    }

    // Vô hiệu hóa các callback từ lần đọc trước
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;

    synthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(content);

    utterance.lang = "vi-VN";
    utterance.rate = 0.95;

    utterance.onstart = () => {
      if (requestIdRef.current !== requestId) return;

      setIsSpeaking(true);
      setStatusMessage("Đang đọc kết quả.");
    };

    utterance.onend = () => {
      if (requestIdRef.current !== requestId) return;

      setIsSpeaking(false);
      setStatusMessage("Đã đọc xong kết quả.");
    };

    utterance.onerror = () => {
      if (requestIdRef.current !== requestId) return;

      setIsSpeaking(false);
      setStatusMessage(
        "Không thể đọc nội dung. Bạn hãy thử lại."
      );
    };

    setIsSpeaking(true);
    setStatusMessage("Đang chuẩn bị đọc kết quả.");

    try {
      synthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
      setStatusMessage(
        "Không thể khởi động chức năng đọc văn bản."
      );
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        className="btn-ghost"
        onClick={speak}
        aria-label={
          isSpeaking ? "Dừng đọc kết quả" : "Đọc to kết quả"
        }
        aria-pressed={isSpeaking}
      >
        {isSpeaking ? "⏹ Dừng đọc" : "🔊 Đọc to kết quả"}
      </button>

      {statusMessage && (
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="text-base text-slate-600"
        >
          {statusMessage}
        </p>
      )}
    </div>
  );
}
