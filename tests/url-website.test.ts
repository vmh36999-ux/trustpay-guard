import { describe, expect, it } from "vitest";
import {
  fetchWebsite,
  isPublicInternetAddress,
  parseHtmlWebsiteSummary,
} from "@/lib/url/website-fetcher";
import { websiteContentSignals } from "@/lib/url/website-signals";


describe("Safe website fetcher guards", () => {
  it("cho phép một số IPv4 public phổ biến", () => {
    expect(isPublicInternetAddress("8.8.8.8")).toBe(true);
    expect(isPublicInternetAddress("1.1.1.1")).toBe(true);
  });

  it.each([
    "0.0.0.0",
    "10.0.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "224.0.0.1",
    "240.0.0.1",
  ])("từ chối IPv4 non-public: %s", (ip) => {
    expect(isPublicInternetAddress(ip)).toBe(false);
  });

  it("chỉ cho phép IPv6 global unicast và chặn loopback/private/documentation", () => {
    expect(isPublicInternetAddress("2606:4700:4700::1111")).toBe(true);
    expect(isPublicInternetAddress("::1")).toBe(false);
    expect(isPublicInternetAddress("fc00::1")).toBe(false);
    expect(isPublicInternetAddress("fe80::1")).toBe(false);
    expect(isPublicInternetAddress("2001:db8::1")).toBe(false);
  });

  it("chặn localhost, IP nội bộ và URL chứa thông tin đăng nhập trước khi mở socket", async () => {
    await expect(fetchWebsite("http://127.0.0.1/")).resolves.toMatchObject({
      status: "blocked",
      errorCode: "NON_PUBLIC_IP",
    });
    await expect(fetchWebsite("http://localhost/")).resolves.toMatchObject({
      status: "blocked",
      errorCode: "NON_PUBLIC_HOSTNAME",
    });
    await expect(fetchWebsite("https://user:secret@example.com/")).resolves.toMatchObject({
      status: "blocked",
      errorCode: "URL_CREDENTIALS_NOT_ALLOWED",
    });
    await expect(fetchWebsite("http://[::1]/")).resolves.toMatchObject({
      status: "blocked",
      errorCode: "NON_PUBLIC_IP",
    });
    await expect(fetchWebsite("file:///etc/passwd")).resolves.toMatchObject({
      status: "blocked",
      errorCode: "UNSUPPORTED_PROTOCOL",
    });
  });
});

describe("Static HTML extraction", () => {
  it("lấy title, description, văn bản hiển thị và metadata form nhưng bỏ script/input value", () => {
    const html = `<!doctype html>
      <html><head>
        <title>Trang đăng nhập ngân hàng</title>
        <meta name="description" content="Xác minh tài khoản">
        <script>stealCredentials()</script>
      </head><body>
        <h1>Vietcombank - Đăng nhập</h1>
        <p>Vui lòng nhập mã xác thực.</p>
        <form action="https://collector.example/submit" method="post">
          <input type="password" name="password" value="must-not-be-returned">
          <input type="text" name="otp_code" placeholder="Mã OTP">
        </form>
      </body></html>`;

    const summary = parseHtmlWebsiteSummary(
      html,
      "https://lookalike.example/login",
    );

    expect(summary.title).toBe("Trang đăng nhập ngân hàng");
    expect(summary.description).toBe("Xác minh tài khoản");
    expect(summary.text).toContain("Vietcombank");
    expect(summary.text).toContain("mã xác thực");
    expect(summary.text).not.toContain("stealCredentials");
    expect(summary.text).not.toContain("must-not-be-returned");
    expect(summary.forms).toEqual([
      expect.objectContaining({
        method: "post",
        actionHost: "collector.example",
        externalAction: true,
        hasPasswordField: true,
        hasOtpField: true,
      }),
    ]);

    const signals = websiteContentSignals({
      status: "fetched",
      host: "lookalike.example",
      finalHost: "lookalike.example",
      httpStatus: 200,
      contentType: "text/html",
      title: summary.title,
      description: summary.description,
      text: summary.text,
      forms: summary.forms,
      redirects: 0,
      errorCode: null,
    });
    expect(signals.some((signal) => signal.level === "suspicious")).toBe(true);
  });
});