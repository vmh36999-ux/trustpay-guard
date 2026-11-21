"use client";
/** TODO(P9): thử trên iOS/Android; có thể ẩn nếu trình duyệt không có giọng vi-VN. */
export default function SpeakButton({ text }: { text: string }) {
  const speak = () => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "vi-VN";
    window.speechSynthesis.speak(u);
  };
  return <button className="btn-ghost" onClick={speak}>🔊 Đọc to kết quả</button>;
}
