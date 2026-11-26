
/**
 * @vitest-environment jsdom
 */

import React from "react";

import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import type { ReactNode } from "react";
import type { Analysis } from "@/lib/ai/schema";

import ResultCard from "@/components/ResultCard";

// Mock next/link để test component độc lập với Next.js router.
vi.mock("next/link", async () => {
  const { createElement } = await import("react");

  return {
    default: ({
      href,
      children,
      className,
    }: {
      href: string;
      children: ReactNode;
      className?: string;
    }) =>
      createElement(
        "a",
        { href, className },
        children,
      ),
  };
});

const mockAnalysis = {
  risk_level: "dangerous",
  scam_type: "bank_impersonation",
  confidence: 0.95,
  headline: "Có dấu hiệu giả mạo ngân hàng",
  reasons: [
    "Tin nhắn tạo áp lực khóa tài khoản.",
    "Đường link có dấu hiệu giả mạo thương hiệu.",
  ],
  actions: [
    "Không mở đường link đáng ngờ.",
    "Tự mở ứng dụng ngân hàng để kiểm tra.",
  ],
  evidence_used: [
    "Tên miền không khớp với thương hiệu được nhắc đến.",
  ],
  share_message:
    "Tin nhắn này có dấu hiệu giả mạo ngân hàng. Không nên mở đường link.",
  limitations:
    "Chưa xác minh được danh tính người gửi.",
} as unknown as Analysis;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ResultCard", () => {
  it("hiển thị mức rủi ro và nội dung phân tích", () => {
    render(<ResultCard r={mockAnalysis} />);

    expect(screen.getByText("Nguy hiểm")).toBeTruthy();

    expect(
      screen.getByRole("heading", {
        name: "Có dấu hiệu giả mạo ngân hàng",
      }),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Tin nhắn tạo áp lực khóa tài khoản.",
      ),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Không mở đường link đáng ngờ.",
      ),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Chưa xác minh được danh tính người gửi.",
      ),
    ).toBeTruthy();
  });

  it("hiển thị bằng chứng phân tích", () => {
    render(<ResultCard r={mockAnalysis} />);

    fireEvent.click(
      screen.getByText("AI đã dựa vào những gì?"),
    );

    expect(
      screen.getByText(
        "Tên miền không khớp với thương hiệu được nhắc đến.",
      ),
    ).toBeTruthy();
  });

  it("sao chép tin nhắn gửi người thân", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);

    const originalClipboard =
      Object.getOwnPropertyDescriptor(
        navigator,
        "clipboard",
      );

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    try {
      render(<ResultCard r={mockAnalysis} />);

      fireEvent.click(
        screen.getByRole("button", {
          name: /Sao chép tin nhắn/,
        }),
      );

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith(
          mockAnalysis.share_message,
        );
      });

      expect(
        screen.getByText(
          "Đã sao chép tin nhắn. Bạn có thể dán vào Zalo hoặc SMS.",
        ),
      ).toBeTruthy();
    } finally {
      if (originalClipboard) {
        Object.defineProperty(
          navigator,
          "clipboard",
          originalClipboard,
        );
      } else {
        Reflect.deleteProperty(navigator, "clipboard");
      }
    }
  });

  it("tạo link xác nhận cho người thân", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        link: "/family/demo-token",
      }),
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<ResultCard r={mockAnalysis} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: /Nhờ người thân xem/,
      }),
    );

    expect(
      await screen.findByText(
        "Link xác nhận cho người thân",
      ),
    ).toBeTruthy();

    const link = screen.getByRole("link", {
      name: "/family/demo-token",
    });

    expect(link.getAttribute("href")).toBe(
      "/family/demo-token",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/family",
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );
  });

  it("hiển thị thông báo khi API family thất bại", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({
        error: "Không thể tạo link lúc này.",
      }),
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<ResultCard r={mockAnalysis} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: /Nhờ người thân xem/,
      }),
    );

    expect(
      await screen.findByText(
        "Không thể tạo link lúc này.",
      ),
    ).toBeTruthy();
  });

  it("hiển thị thông tin bill và trạng thái từng trường khi bật billMode", () => {
    const billAnalysis = {
      ...mockAnalysis,
      extracted: {
        amount: "1.000.000 VND",
        sender: "Nguyen Van A",
        receiver: "Nguyen Van B",
        bank_name: null,
        account_hint: "****1234",
        txn_time: "26/11/2026 16:00",
        txn_id: null,
        unreadable_fields: ["txn_id"],
        not_detected_fields: ["bank_name"],
      },
    } as unknown as Analysis;

    render(
      <ResultCard
        r={billAnalysis}
        billMode
      />,
    );

    expect(
      screen.getByRole("heading", {
        name: "Thông tin trích xuất từ bill",
      }),
    ).toBeTruthy();

    expect(
      screen.getByText("Số tiền giao dịch"),
    ).toBeTruthy();

    expect(
      screen.getByText("1.000.000 VND"),
    ).toBeTruthy();

    // Mỗi trạng thái xuất hiện hai lần:
    // Một lần ở nội dung trường và một lần ở nhãn trạng thái.
    expect(
      screen.getAllByText("Có dấu vết nhưng không đọc rõ"),
    ).toHaveLength(2);

    expect(
      screen.getAllByText("Không tìm thấy trong văn bản OCR"),
    ).toHaveLength(2);

    expect(
      screen.getByText(/không chứng minh/),
    ).toBeTruthy();
  });

  it("hiển thị hướng dẫn khi bill không có dữ liệu extracted", () => {
    render(
      <ResultCard
        r={mockAnalysis}
        billMode
      />,
    );

    expect(
      screen.getByText(
        "Chưa trích xuất được thông tin giao dịch",
      ),
    ).toBeTruthy();

    expect(
      screen.getByText(/Ảnh có thể bị mờ/),
    ).toBeTruthy();
  });
});
