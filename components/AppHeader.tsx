"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PRIMARY_LINKS = [
  { href: "/scan", label: "Kiểm tra tin nhắn" },
  { href: "/bill", label: "Kiểm tra bill" },
  { href: "/lookup", label: "Tra cứu" },
  { href: "/family", label: "Người thân" },
];

const SECONDARY_LINKS = [
  { href: "/admin", label: "Thống kê" },
  { href: "/login", label: "Tài khoản" },
];

export default function AppHeader() {
  const pathname = usePathname();

  function isActive(href: string) {
    return href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(`${href}/`);
  }

  function navLink(href: string, label: string, secondary = false) {
    const active = isActive(href);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={`nav-link ${active ? "nav-link-active" : ""} ${secondary ? "nav-link-secondary" : ""}`}
      >
        {label}
      </Link>
    );
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="brand" aria-label="TrustPay Guard - Trang chủ">
          <span className="brand-mark" aria-hidden="true">TP</span>
          <span className="brand-copy">
            <span className="brand-name">TrustPay Guard</span>
            <span className="brand-tagline">Kiểm tra trước khi tin, trước khi chuyển</span>
          </span>
        </Link>

        <nav aria-label="Dịch vụ chính" className="primary-nav">
          {PRIMARY_LINKS.map(({ href, label }) => navLink(href, label))}
        </nav>

        <nav aria-label="Tài khoản và quản trị" className="secondary-nav">
          {SECONDARY_LINKS.map(({ href, label }) => navLink(href, label, true))}
        </nav>
      </div>
    </header>
  );
}
