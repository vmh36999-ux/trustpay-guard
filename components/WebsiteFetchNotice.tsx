import type { ReactNode } from "react";

export type WebsiteFetchInfo = {
  status: "fetched" | "not_html" | "blocked" | "unavailable" | "too_large" | "http_error";
  host: string | null;
  finalHost: string | null;
  httpStatus: number | null;
  contentType: string | null;
  title: string | null;
  redirects: number;
  trustStatus: "verified_official" | "official_domain_http" | "official_domain_unavailable" | "redirected_elsewhere" | "unverified";
  trustMessage: string;
  brandName: string | null;
  officialDomain: string | null;
  isOfficialDomain: boolean;
  secureConnection: boolean;
  verifiedOfficial: boolean;
};

function statusMessage(status: WebsiteFetchInfo["status"]): string {
  switch (status) {
    case "fetched": return "Đã đọc được nội dung HTML tĩnh của website.";
    case "not_html": return "Địa chỉ này không trả về trang HTML có thể phân tích.";
    case "blocked": return "Đích truy cập bị chặn bởi quy tắc an toàn của hệ thống.";
    case "too_large": return "Trang quá lớn nên hệ thống không tải nội dung.";
    case "http_error": return "Website trả về lỗi HTTP, không đọc được nội dung trang.";
    default: return "Không thể tải nội dung website tại thời điểm kiểm tra.";
  }
}

export default function WebsiteFetchNotice({
  websiteFetch,
}: {
  websiteFetch: WebsiteFetchInfo;
}): ReactNode {
  const fetched = websiteFetch.status === "fetched";
  const verified = websiteFetch.trustStatus === "verified_official";
  const trustTone = verified
    ? "alert alert-success"
    : websiteFetch.trustStatus === "redirected_elsewhere"
      ? "alert alert-danger"
      : "alert alert-warning";

  return (
    <section className="card space-y-2" aria-labelledby="website-fetch-title">
      <h2 id="website-fetch-title" className="section-title">Phân tích nội dung website</h2>
      <p className={fetched ? "alert alert-success" : "alert alert-warning"}>
        {statusMessage(websiteFetch.status)}
      </p>
      <div className={trustTone}>
        <p className="font-semibold">
          {verified ? "Tên miền chính thức đã được xác minh" : "Trạng thái xác minh tên miền"}
        </p>
        <p className="text-sm">{websiteFetch.trustMessage}</p>
        {verified && (
          <p className="mt-1 text-xs">
            Xác minh này áp dụng cho tên miền và kết nối HTTPS, không chứng minh mọi bài đăng, tin nhắn hoặc liên kết bên trong website đều an toàn.
          </p>
        )}
      </div>
      {websiteFetch.title && (
        <p className="text-sm"><span className="font-semibold">Tiêu đề:</span> {websiteFetch.title}</p>
      )}
      <p className="text-sm text-slate-600">
        Tên miền: {websiteFetch.host ?? "không xác định"}
        {websiteFetch.finalHost && websiteFetch.finalHost !== websiteFetch.host
          ? ` → ${websiteFetch.finalHost}`
          : ""}
      </p>
      <p className="text-xs text-slate-500">
        HTTP: {websiteFetch.httpStatus ?? "không có"} · Chuyển hướng: {websiteFetch.redirects} · Loại nội dung: {websiteFetch.contentType ?? "không xác định"}
      </p>
      <p className="text-xs text-slate-500">Kết quả chỉ phản ánh HTML tĩnh tại thời điểm kiểm tra; không chứng minh website tuyệt đối an toàn hoặc độc hại.</p>
    </section>
  );
}