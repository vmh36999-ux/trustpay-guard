/**
 * @vitest-environment jsdom
 */

import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

import type { ErrorInfo } from "@/lib/errors";
import ErrorPanel from "@/components/ErrorPanel";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ErrorPanel", () => {
  it("hiển thị thông báo lỗi", () => {
    const error: ErrorInfo = {
      code: "NETWORK",
      message: "Không kết nối được mạng.",
      canRetry: true,
    };

    render(
      <ErrorPanel
        error={error}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("alert"),
    ).toBeTruthy();

    expect(
      screen.getByText("Không kết nối được mạng."),
    ).toBeTruthy();
  });

  it("hiển thị nút retry khi lỗi cho phép thử lại", () => {
    const error: ErrorInfo = {
      code: "SERVER",
      message: "Hệ thống đang bận.",
      canRetry: true,
    };

    render(
      <ErrorPanel
        error={error}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", {
        name: "Thử lại",
      }),
    ).toBeTruthy();
  });

  it("gọi callback khi người dùng bấm retry", () => {
    const onRetry = vi.fn();

    const error: ErrorInfo = {
      code: "NETWORK",
      message: "Không kết nối được mạng.",
      canRetry: true,
    };

    render(
      <ErrorPanel
        error={error}
        onRetry={onRetry}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Thử lại",
      }),
    );

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("không hiển thị retry nếu lỗi không cho phép thử lại", () => {
    const error: ErrorInfo = {
      code: "BAD_INPUT",
      message: "Nội dung chưa hợp lệ.",
      canRetry: false,
    };

    render(
      <ErrorPanel
        error={error}
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole("button"),
    ).toBeNull();

    expect(
      screen.getByText("Nội dung chưa hợp lệ."),
    ).toBeTruthy();
  });

  it("đếm ngược Retry-After rồi cho phép thử lại", () => {
    vi.useFakeTimers();

    const error: ErrorInfo = {
      code: "RATE_LIMIT",
      message: "Bạn cần chờ trước khi thử lại.",
      retryAfter: 2,
      canRetry: true,
    };

    const onRetry = vi.fn();

    render(
      <ErrorPanel
        error={error}
        onRetry={onRetry}
      />,
    );

    const button = screen.getByRole("button", {
      name: "Thử lại sau 2 giây",
    }) as HTMLButtonElement;

    // Trong thời gian chờ, nút phải bị khóa.
    expect(button.disabled).toBe(true);

    // Sau 1 giây, bộ đếm còn 1 giây.
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(
      screen.getByRole("button", {
        name: "Thử lại sau 1 giây",
      }),
    ).toBeTruthy();

    // Sau 1 giây nữa, nút được mở khóa.
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    const retryButton = screen.getByRole("button", {
      name: "Thử lại",
    }) as HTMLButtonElement;

    expect(retryButton.disabled).toBe(false);

    fireEvent.click(retryButton);

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
