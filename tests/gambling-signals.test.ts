import { describe, expect, it } from "vitest";
import {
  applyGamblingRiskDecision,
  detectGamblingSignals,
} from "../lib/url/gambling-signals";

describe("P13.2 gambling website signals", () => {
  it("detects online Tai Xiu promoted as a way to make money", () => {
    const result = detectGamblingSignals(
      "Tài Xỉu Online Dogmilo - App Game Tài Xỉu Online Kiếm Tiền Uy Tín",
    );
    expect(result.risk).toBe("dangerous");
    expect(result.signals.length).toBeGreaterThan(0);
  });

  it("detects betting and bookmaker language", () => {
    expect(detectGamblingSignals("Nhà cái cá độ bóng đá, tỷ lệ cược hấp dẫn").risk)
      .toBe("dangerous");
  });

  it("detects casino with deposit and withdrawal language", () => {
    expect(detectGamblingSignals("Casino online nạp tiền rút tiền nhanh").risk)
      .toBe("dangerous");
  });

  it("detects game bài đổi thưởng", () => {
    expect(detectGamblingSignals("Game bài đổi thưởng nhận thưởng tiền mặt").risk)
      .toBe("dangerous");
  });

  it("marks gambling game promotion without money evidence as suspicious", () => {
    expect(detectGamblingSignals("Trang giới thiệu trò chơi Tài Xỉu").risk)
      .toBe("suspicious");
  });

  it("does not flag an ordinary video game", () => {
    expect(detectGamblingSignals("Game nhập vai phiêu lưu thế giới mở").risk)
      .toBe("none");
  });

  it("does not flag a generic payment page", () => {
    expect(detectGamblingSignals("Thanh toán hóa đơn điện nước trực tuyến").risk)
      .toBe("none");
  });

  it("preserves an existing dangerous result", () => {
    const result = applyGamblingRiskDecision(
      { risk_level: "dangerous", reasons: ["Existing rule"], evidence_used: [] },
      { risk: "suspicious", signals: ["Có nội dung quảng bá trò chơi Tài Xỉu"] },
    );
    expect(result.risk_level).toBe("dangerous");
    expect(result.reasons).toContain("Existing rule");
  });

  it("raises safe to dangerous when strong betting evidence exists", () => {
    const result = applyGamblingRiskDecision(
      { risk_level: "safe", reasons: ["Safe"], evidence_used: [] },
      detectGamblingSignals("Tài Xỉu Online nạp tiền rút tiền kiếm tiền"),
    );
    expect(result.risk_level).toBe("dangerous");
    expect(result.reasons.length).toBeLessThanOrEqual(5);
  });

  it("raises safe to suspicious when only gambling activity is detected", () => {
    const result = applyGamblingRiskDecision(
      { risk_level: "safe", reasons: ["Safe"], evidence_used: [] },
      detectGamblingSignals("Trang giới thiệu trò chơi Tài Xỉu"),
    );
    expect(result.risk_level).toBe("suspicious");
  });
});
