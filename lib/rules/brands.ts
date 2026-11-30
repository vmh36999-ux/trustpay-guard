
export type BrandRule = {
  name: string;
  domains: string[];
  aliases?: string[];
};

// Domains được đối chiếu với website chính thức hoặc nguồn xác nhận
// của tổ chức. Cập nhật kiểm chứng: 26/11/2026.
export const BRANDS: BrandRule[] = [
  {
    name: "Vietcombank",
    domains: ["vietcombank.com.vn"],
    aliases: ["VCB"],
  },
  {
    name: "Techcombank",
    domains: ["techcombank.com"],
    aliases: ["TCB"],
  },
  {
    name: "BIDV",
    domains: ["bidv.com.vn"],
  },
  {
    name: "VietinBank",
    domains: ["vietinbank.vn"],
  },
  {
    name: "MBBank",
    domains: ["mbbank.com.vn"],
    aliases: ["MB"],
  },
  {
    name: "ACB",
    domains: ["acb.com.vn"],
  },
  {
    name: "Agribank",
    domains: ["agribank.com.vn"],
  },
  {
    name: "TPBank",
    domains: ["tpb.vn"],
    aliases: ["TPB"],
  },
  {
    name: "MoMo",
    domains: ["momo.vn"],
  },
  {
    name: "ZaloPay",
    domains: ["zalopay.vn"],
  },
  {
    name: "VNPAY",
    domains: ["vnpay.vn"],
  },
  {
    name: "Viettel Money",
    domains: [
      "viettelmoney.vn",
      "viettelpay.vn", // Domain cũ, hiện redirect về Viettel Money.
    ],
    aliases: ["ViettelPay"],
  },
  {
    name: "Shopee",
    domains: ["shopee.vn"],
  },
  {
    name: "Lazada",
    domains: ["lazada.vn"],
  },
  {
    name: "Tiki",
    domains: ["tiki.vn"],
  },
  {
    name: "ViettelPost",
    domains: ["viettelpost.vn"],
  },
  {
    name: "GHN",
    domains: ["ghn.vn"],
    aliases: ["GiaoHangNhanh", "Giao Hàng Nhanh"],
  },
  {
    name: "Vietnam Post",
    domains: ["vnpost.vn"],
    aliases: ["VNPost", "Bưu điện Việt Nam"],
  },
  // P13.1 official domain allowlist: keep entries at registrable-domain level.
  {
    name: "Facebook",
    domains: ["facebook.com"],
    aliases: ["Meta"],
  },
  {
    name: "Google",
    domains: ["google.com"],
  },
  {
    name: "Microsoft",
    domains: ["microsoft.com"],
  },
];
