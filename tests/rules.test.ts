
import { describe, it, expect, vi } from "vitest";
import { textSignals } from "@/lib/rules/text";
import {
  urlStaticSignals,
  domainAgeSignals,
} from "@/lib/rules/url";
import { maskSensitive } from "@/lib/privacy/mask";
import {
  hashTarget,
  normalize,
  reportSignals,
} from "@/lib/rules/account";
import { AnalysisSchema } from "@/lib/ai/schema";
import { enforceFloor } from "@/lib/ai/guardrail";

describe("textSignals", () => {
  // Yêu cầu OTP thiếu ngữ cảnh chỉ được đánh dấu suspicious.
  it("không kết luận dangerous khi yêu cầu OTP thiếu ngữ cảnh", () => {
    const signals = textSignals(
      "Vui lòng cung cấp mã OTP để xác nhận",
    );

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);

    expect(
      signals.some((s) => s.level === "suspicious"),
    ).toBe(true);
  });

  it("tin giao hàng bình thường không có dấu hiệu cứng", () => {
    const signals = textSignals(
      "Đơn hàng của bạn đã giao thành công. Cảm ơn bạn.",
    );

    expect(signals.filter((s) => s.level)).toHaveLength(0);
  });

  it("phát hiện yêu cầu chuyển tiền để nhận thưởng", () => {
    const signals = textSignals(
      "Bạn đã trúng thưởng 50 triệu đồng. Chuyển 500000 VND để nhận thưởng.",
    );

    expect(
      signals.some(
        (s) =>
          s.level === "dangerous" &&
          s.scamType === "lottery_prize",
      ),
    ).toBe(true);
  });

  it("không dangerous khi chỉ thông báo trúng thưởng", () => {
    const signals = textSignals(
      "Bạn đã trúng thưởng 50 triệu đồng. Liên hệ tổng đài để nhận thông tin.",
    );

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });

  it("không dangerous khi cảnh báo không chuyển tiền nhận thưởng", () => {
    const signals = textSignals(
      "Cảnh báo: không chuyển tiền để nhận thưởng vì đây có thể là lừa đảo.",
    );

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });

  // Yêu cầu đọc OTP cho người khác là dangerous.
  it("dangerous khi yêu cầu đọc OTP qua điện thoại", () => {
    const signals = textSignals(
      "Nhân viên ngân hàng yêu cầu bạn đọc mã OTP qua điện thoại.",
    );

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(true);
  });

  it("dangerous khi yêu cầu gửi OTP qua Zalo", () => {
    const signals = textSignals(
      "Gửi mã OTP cho nhân viên qua Zalo để mở khóa tài khoản.",
    );

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(true);
  });

  // Nhập OTP trong app không mặc nhiên là dangerous.
  it("không dangerous khi nhập OTP vào ứng dụng ngân hàng", () => {
    const signals = textSignals(
      "Vui lòng nhập mã OTP vào ứng dụng ngân hàng để xác nhận giao dịch.",
    );

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });

  it("không dangerous khi cảnh báo không chia sẻ OTP", () => {
    const signals = textSignals(
      "Không chia sẻ OTP cho bất kỳ ai, kể cả người tự xưng là ngân hàng.",
    );

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });

  // UPDATED: Kiểm tra yêu cầu chuyển tiền để nhận thưởng.
  it("phát hiện yêu cầu chuyển tiền để nhận thưởng", () => {
    const signals = textSignals(
      "Bạn đã trúng thưởng 50 triệu đồng. Chuyển 500000 VND để nhận thưởng.",
    );

    expect(
      signals.some(
        (signal) =>
          signal.level === "dangerous" &&
          signal.scamType === "lottery_prize",
      ),
    ).toBe(true);
  });

  // UPDATED: Không nâng mức nguy hiểm chỉ vì nhắc đến trúng thưởng.
  it("không nâng thành dangerous khi chỉ thông báo trúng thưởng", () => {
    const signals = textSignals(
      "Bạn đã trúng thưởng 50 triệu đồng. Liên hệ tổng đài để nhận thông tin.",
    );

    expect(
      signals.some((signal) => signal.level === "dangerous"),
    ).toBe(false);
  });

  // UPDATED: Tránh cảnh báo nhầm khi người dùng đang cảnh báo người khác.
  it("không nâng thành dangerous khi câu cảnh báo yêu cầu không chuyển tiền", () => {
    const signals = textSignals(
      "Cảnh báo: không chuyển tiền để nhận thưởng vì đây có thể là lừa đảo.",
    );

    expect(
      signals.some((signal) => signal.level === "dangerous"),
    ).toBe(false);
  });
});

describe("urlStaticSignals", () => {
  it("phát hiện tên miền giả thương hiệu", () => {
    const signals = urlStaticSignals(
      "http://vcb-xacthuc.top",
    );

    expect(
      signals.some((s) =>
        s.text.includes("giả mạo thương hiệu Vietcombank"),
      ),
    ).toBe(true);

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });

  it("nhận ra tên miền chính thức", () => {
    const signals = urlStaticSignals(
      "https://www.vietcombank.com.vn/vi",
    );

    expect(
      signals.some((s) => s.text.includes("tên miền chính thức")),
    ).toBe(true);

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });

  it("nhận diện IP là suspicious, không mặc định dangerous", () => {
    const signals = urlStaticSignals(
      "http://192.168.1.10/login",
    );

    expect(
      signals.some((s) => s.level === "suspicious"),
    ).toBe(true);

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });

  it("chấp nhận subdomain chính thức của ngân hàng", () => {
    const signals = urlStaticSignals(
      "https://login.vietcombank.com.vn",
    );

    expect(
      signals.some((s) => s.text.includes("tên miền chính thức")),
    ).toBe(true);

    expect(
      signals.some((s) => s.text.includes("giả mạo")),
    ).toBe(false);
  });

  it("không chấp nhận domain giả chứa domain chính thức làm hậu tố", () => {
    const signals = urlStaticSignals(
      "https://vietcombank.com.vn.fake-site.com",
    );

    expect(
      signals.some((s) =>
        s.text.includes("giả mạo thương hiệu Vietcombank"),
      ),
    ).toBe(true);

    expect(
      signals.some((s) => s.text.includes("tên miền chính thức")),
    ).toBe(false);
  });

  it("phát hiện domain giả dùng alias VCB", () => {
    const signals = urlStaticSignals(
      "https://vcb-login.com",
    );

    expect(
      signals.some((s) =>
        s.text.includes("giả mạo thương hiệu Vietcombank"),
      ),
    ).toBe(true);

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });

  it("phát hiện domain giả dùng alias GHN", () => {
    const signals = urlStaticSignals(
      "https://ghn-vanchuyen.com",
    );

    expect(
      signals.some((s) =>
        s.text.includes("giả mạo thương hiệu GHN"),
      ),
    ).toBe(true);
  });

  it("không tự kết luận Punycode là dangerous", () => {
    const signals = urlStaticSignals(
      "https://xn--example-123.com",
    );

    expect(
      signals.some((s) => s.level === "suspicious"),
    ).toBe(true);

    expect(
      signals.some((s) => s.level === "dangerous"),
    ).toBe(false);
  });
});

describe("maskSensitive", () => {
  it("che OTP, CCCD, số thẻ", () => {
    expect(
      maskSensitive("OTP của bạn là 482913"),
    ).toContain("[MÃ]");

    expect(
      maskSensitive("CCCD 012345678901"),
    ).toContain("[CCCD]");

    expect(
      maskSensitive("thẻ 4111 1111 1111 1111"),
    ).toContain("****1111");
  });
});

describe("account hashing", () => {
  it("chuẩn hóa cho ra cùng hash", () => {
    expect(
      normalize("phone", "+84 912.345.678"),
    ).toBe("0912345678");

    expect(
      hashTarget("phone", "+84912345678"),
    ).toBe(
      hashTarget("phone", "0912 345 678"),
    );
  });
});

describe("community report signals", () => {
  it("không cảnh báo khi chưa có báo cáo", () => {
    const signals = reportSignals(0);

    expect(signals).toHaveLength(1);
    expect(signals[0]?.level).toBeUndefined();
    expect(signals[0]?.text).toContain(
      "không đồng nghĩa là an toàn",
    );
  });

  it("suspicious khi có 1 reporter", () => {
    const signals = reportSignals(1);

    expect(signals[0]?.level).toBe("suspicious");
    expect(signals[0]?.text).toContain("1 báo cáo");
  });

  it("suspicious khi có 2 reporter", () => {
    const signals = reportSignals(2);

    expect(signals[0]?.level).toBe("suspicious");
    expect(signals[0]?.text).toContain("2 báo cáo");
  });

  it("dangerous khi có 3 reporter", () => {
    const signals = reportSignals(3);

    expect(signals[0]?.level).toBe("dangerous");
    expect(signals[0]?.text).toContain("3 người khác nhau");
  });

  it("dangerous khi có 5 reporter", () => {
    const signals = reportSignals(5);

    expect(signals[0]?.level).toBe("dangerous");
    expect(signals[0]?.text).toContain("5 người khác nhau");
  });
});

describe("schema & guardrail", () => {
  const base = {
    risk_level: "safe",
    confidence: 0.9,
    scam_type: "none",
    headline: "ok",
    reasons: ["a"],
    actions: ["b"],
    evidence_used: [],
    share_message: "x",
    limitations: "y",
  };

  it("từ chối JSON sai", () => {
    expect(
      AnalysisSchema.safeParse({
        ...base,
        risk_level: "weird",
      }).success,
    ).toBe(false);
  });

  it("không cho AI hạ dưới mức nguy hiểm khi có bằng chứng cứng", () => {
    const analysis = AnalysisSchema.parse(base);

    expect(
      enforceFloor(analysis, [
        { text: "Yêu cầu OTP", level: "dangerous" },
      ]).risk_level,
    ).toBe("dangerous");
  });
});

describe("domainAgeSignals RDAP cache", () => {
  function mockRdapFetch() {
    const registrationDate = new Date(
      Date.now() - 5 * 86_400_000,
    ).toISOString();

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          events: [
            {
              eventAction: "registration",
              eventDate: registrationDate,
            },
          ],
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/rdap+json",
          },
        },
      ),
    );

    vi.stubGlobal("fetch", fetchMock);

    return fetchMock;
  }

  it("lấy đúng domain đăng ký với suffix nhiều cấp .com.vn", async () => {
    const fetchMock = mockRdapFetch();

    try {
      const signals = await domainAgeSignals(
        "https://shop.vietcombank.com.vn",
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);

      expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
        "https://rdap.org/domain/vietcombank.com.vn",
      );

      expect(
        signals.some((signal) =>
          signal.text.includes("Tên miền mới đăng ký"),
        ),
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("cache kết quả RDAP cho những lần tra cứu tiếp theo", async () => {
    const fetchMock = mockRdapFetch();

    try {
      await domainAgeSignals(
        "https://rdap-cache-reuse-p3-demo.com",
      );

      await domainAgeSignals(
        "https://rdap-cache-reuse-p3-demo.com",
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("chỉ gọi RDAP một lần khi nhiều request cùng domain đồng thời", async () => {
    const fetchMock = mockRdapFetch();

    try {
      const results = await Promise.all([
        domainAgeSignals(
          "https://rdap-dedup-p3-demo.com",
        ),
        domainAgeSignals(
          "https://rdap-dedup-p3-demo.com",
        ),
        domainAgeSignals(
          "https://sub.rdap-dedup-p3-demo.com",
        ),
      ]);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("không gọi RDAP khi đầu vào là địa chỉ IP", async () => {
    const fetchMock = mockRdapFetch();

    try {
      const signals = await domainAgeSignals(
        "https://192.168.1.10/login",
      );

      expect(signals).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
