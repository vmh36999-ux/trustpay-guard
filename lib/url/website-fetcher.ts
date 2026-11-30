// Server-only: imported exclusively by the Node.js API route.

import { lookup } from "node:dns/promises";
import {
  request as httpRequest,
  type ClientRequest,
  type IncomingHttpHeaders,
  type RequestOptions as HttpRequestOptions,
} from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

const DNS_TIMEOUT_MS = 1_200;
const REQUEST_TIMEOUT_MS = 3_500;
const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_TEXT_CHARS = 3_000;
const MAX_FORMS = 12;
const MAX_RESPONSE_HEADERS_BYTES = 16 * 1024;

type ResolvedAddress = {
  address: string;
  family: 4 | 6;
};

export type WebsiteFormSummary = {
  method: "get" | "post" | "other";
  actionHost: string | null;
  externalAction: boolean;
  hasPasswordField: boolean;
  hasOtpField: boolean;
};

export type HtmlWebsiteSummary = {
  title: string | null;
  description: string | null;
  text: string;
  forms: WebsiteFormSummary[];
};

export type WebsiteFetchStatus =
  | "fetched"
  | "not_html"
  | "blocked"
  | "unavailable"
  | "too_large"
  | "http_error";

export type WebsiteFetchResult = {
  status: WebsiteFetchStatus;
  host: string | null;
  finalHost: string | null;
  httpStatus: number | null;
  contentType: string | null;
  title: string | null;
  description: string | null;
  text: string;
  forms: WebsiteFormSummary[];
  redirects: number;
  errorCode: string | null;
};

type RawHttpResponse = {
  statusCode: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
};

class WebsiteFetchError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "WebsiteFetchError";
  }
}

function errorCode(error: unknown): string {
  return error instanceof WebsiteFetchError
    ? error.code
    : error instanceof Error && /timeout/i.test(error.message)
      ? "FETCH_TIMEOUT"
      : "FETCH_FAILED";
}

function isWithinCidr(address: string, base: string, prefix: number): boolean {
  const toNumber = (value: string) =>
    value.split(".").reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0);
  const value = toNumber(address);
  const network = toNumber(base);
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (value & mask) === (network & mask);
}

function isPublicIpv4(address: string): boolean {
  const blocked: Array<[string, number]> = [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.88.99.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
  ];

  return !blocked.some(([base, prefix]) =>
    isWithinCidr(address, base, prefix),
  );
}

function parseIpv6Words(address: string): number[] | null {
  const value = address.toLowerCase().split("%")[0] ?? "";
  if (!value || value.includes(".")) return null;

  const halves = value.split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1]
    ? halves[1].split(":")
    : [];
  const missing = 8 - left.length - right.length;

  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) {
    return null;
  }

  const words = [
    ...left,
    ...Array(Math.max(0, missing)).fill("0"),
    ...right,
  ].map((part) => Number.parseInt(part || "0", 16));

  if (words.length !== 8 || words.some((word) => !Number.isInteger(word) || word < 0 || word > 0xffff)) {
    return null;
  }

  return words;
}

/** Chỉ chấp nhận địa chỉ IP public global unicast; từ chối private/reserved/link-local. */
export function isPublicInternetAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isPublicIpv4(address);
  if (family !== 6) return false;

  const words = parseIpv6Words(address);
  if (!words) return false;

  const first = words[0] ?? 0;
  const second = words[1] ?? 0;

  // IPv6 global unicast hiện nằm trong 2000::/3.
  if (first < 0x2000 || first > 0x3fff) return false;

  // IETF special-purpose, documentation, 6to4 và documentation prefix.
  if (first === 0x2001 && (second <= 0x01ff || second === 0x0db8)) return false;
  if (first === 0x2002) return false;
  if (first === 0x3fff && (second & 0xf000) === 0) return false;

  return true;
}

function stripIpv6Brackets(hostname: string): string {
  return hostname.replace(/^\[/, "").replace(/\]$/, "");
}

function normalizeWebsiteUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2_048) {
    throw new WebsiteFetchError("INVALID_URL");
  }
  const explicitScheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed)?.[1];
  if (explicitScheme && !/^https?$/i.test(explicitScheme)) {
    throw new WebsiteFetchError("UNSUPPORTED_PROTOCOL");
  }

  let url: URL;
  try {
    const candidate = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    url = new URL(candidate);
  } catch {
    throw new WebsiteFetchError("INVALID_URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebsiteFetchError("UNSUPPORTED_PROTOCOL");
  }
  if (url.username || url.password) {
    throw new WebsiteFetchError("URL_CREDENTIALS_NOT_ALLOWED");
  }

  const hostname = stripIpv6Brackets(url.hostname).toLowerCase().replace(/\.$/, "");
  if (
    !hostname ||
    hostname.includes("%") ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".test") ||
    hostname.endsWith(".example") ||
    hostname.endsWith(".invalid") ||
    hostname.endsWith(".onion")
  ) {
    throw new WebsiteFetchError("NON_PUBLIC_HOSTNAME");
  }

  // Chỉ dùng cổng web chuẩn; tránh truy cập dịch vụ nội bộ trên cổng tùy ý.
  const expectedPort = url.protocol === "https:" ? "443" : "80";
  if (url.port && url.port !== expectedPort) {
    throw new WebsiteFetchError("NON_STANDARD_PORT");
  }

  url.hostname = hostname;
  url.hash = "";
  return url;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new WebsiteFetchError("DNS_TIMEOUT")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function resolvePublicAddress(hostname: string): Promise<ResolvedAddress> {
  const family = isIP(hostname);
  if (family === 4 || family === 6) {
    if (!isPublicInternetAddress(hostname)) {
      throw new WebsiteFetchError("NON_PUBLIC_IP");
    }
    return { address: hostname, family };
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await withTimeout(
      lookup(hostname, { all: true, verbatim: true }),
      DNS_TIMEOUT_MS,
    );
  } catch (error) {
    if (error instanceof WebsiteFetchError) throw error;
    throw new WebsiteFetchError("DNS_LOOKUP_FAILED");
  }

  if (addresses.length === 0 || addresses.length > 16) {
    throw new WebsiteFetchError("DNS_NO_PUBLIC_ADDRESS");
  }

  // Từ chối cả hostname nếu DNS trả về dù chỉ một IP private/reserved.
  if (addresses.some((item) => !isPublicInternetAddress(item.address))) {
    throw new WebsiteFetchError("DNS_RESOLVED_TO_NON_PUBLIC_IP");
  }

  const selected = addresses[0];
  if (!selected || (selected.family !== 4 && selected.family !== 6)) {
    throw new WebsiteFetchError("DNS_NO_PUBLIC_ADDRESS");
  }

  return {
    address: selected.address,
    family: selected.family,
  };
}

function createPinnedLookup(address: ResolvedAddress): NonNullable<HttpRequestOptions["lookup"]> {
  return ((
    _hostname: string,
    options: unknown,
    callback: unknown,
  ) => {
    const complete = callback as (
      error: NodeJS.ErrnoException | null,
      address: string | Array<{ address: string; family: number }>,
      family?: number,
    ) => void;

    const wantsAll =
      !!options &&
      typeof options === "object" &&
      "all" in options &&
      Boolean((options as { all?: boolean }).all);

    if (wantsAll) {
      complete(null, [{ address: address.address, family: address.family }]);
    } else {
      complete(null, address.address, address.family);
    }
  }) as NonNullable<HttpRequestOptions["lookup"]>;
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error("FETCH_FAILED");
}

async function requestOnce(
  url: URL,
  address: ResolvedAddress,
): Promise<RawHttpResponse> {
  const hostname = stripIpv6Brackets(url.hostname);
  const options: HttpRequestOptions = {
    protocol: url.protocol,
    hostname,
    port: url.port ? Number(url.port) : undefined,
    path: `${url.pathname || "/"}${url.search}`,
    method: "GET",
    headers: {
      Accept: "text/html,application/xhtml+xml;q=0.9",
      "Accept-Encoding": "identity",
      "User-Agent": "TrustPayGuard-SafeLinkScanner/1.0",
      Connection: "close",
    },
    agent: false,
    lookup: createPinnedLookup(address),
    maxHeaderSize: MAX_RESPONSE_HEADERS_BYTES,
  };

  return new Promise((resolve, reject) => {
    let settled = false;
    let req: ClientRequest | null = null;

    const finishReject = (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    };

    const finishResolve = (response: RawHttpResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(response);
    };

    const timer = setTimeout(() => {
      req?.destroy(new Error("WEBSITE_FETCH_TIMEOUT"));
      finishReject(new WebsiteFetchError("FETCH_TIMEOUT"));
    }, REQUEST_TIMEOUT_MS);

    const onResponse = (response: import("node:http").IncomingMessage) => {
      const declaredLength = Number(response.headers["content-length"]);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_HTML_BYTES) {
        response.destroy();
        finishReject(new WebsiteFetchError("HTML_TOO_LARGE"));
        req?.destroy();
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buffer.length;
        if (totalBytes > MAX_HTML_BYTES) {
          response.destroy();
          finishReject(new WebsiteFetchError("HTML_TOO_LARGE"));
          req?.destroy();
          return;
        }
        chunks.push(buffer);
      });

      response.on("error", (error) => finishReject(toError(error)));
      response.on("aborted", () => finishReject(new WebsiteFetchError("RESPONSE_ABORTED")));
      response.on("end", () => {
        finishResolve({
          statusCode: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks),
        });
      });
    };

    try {
      req = url.protocol === "https:"
        ? httpsRequest(
            {
              ...options,
              servername: isIP(hostname) ? undefined : hostname,
            },
            onResponse,
          )
        : httpRequest(options, onResponse);
      req.on("error", (error) => finishReject(toError(error)));
      req.end();
    } catch (error) {
      finishReject(toError(error));
    }
  });
}

function readAttribute(attributes: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(
    `(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  ).exec(attributes);
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
}

function decodeHtmlEntities(value: string): string {
  const named: Record<string, string> = {
    amp: "&",
    apos: "'",
    quot: '"',
    lt: "<",
    gt: ">",
    nbsp: " ",
    copy: "©",
    reg: "®",
  };

  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const point = Number.parseInt(code.slice(2), 16);
      try { return Number.isFinite(point) ? String.fromCodePoint(point) : entity; }
      catch { return entity; }
    }
    if (code.startsWith("#")) {
      const point = Number.parseInt(code.slice(1), 10);
      try { return Number.isFinite(point) ? String.fromCodePoint(point) : entity; }
      catch { return entity; }
    }
    return named[code.toLowerCase()] ?? entity;
  });
}

function extractMetaDescription(html: string): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const attributes = tag.replace(/^<meta\b|\s*\/?\s*>$/gi, "");
    const name = (readAttribute(attributes, "name") ?? readAttribute(attributes, "property") ?? "").toLowerCase();
    if (name !== "description" && name !== "og:description") continue;
    const content = readAttribute(attributes, "content");
    if (content) return decodeHtmlEntities(content).slice(0, 400);
  }
  return null;
}

/** Chỉ lấy văn bản hiển thị và metadata form; không giữ input value hay mã script. */
export function parseHtmlWebsiteSummary(html: string, pageUrl: string): HtmlWebsiteSummary {
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()).slice(0, 200) || null
    : null;
  const description = extractMetaDescription(html);
  const baseUrl = new URL(pageUrl);

  const forms: WebsiteFormSummary[] = [];
  const formRegex = /<form\b([^>]*)>([\s\S]*?)<\/form\s*>/gi;
  let formMatch: RegExpExecArray | null;
  while ((formMatch = formRegex.exec(html)) && forms.length < MAX_FORMS) {
    const attributes = formMatch[1] ?? "";
    const content = formMatch[2] ?? "";
    const action = readAttribute(attributes, "action");
    let actionHost: string | null = baseUrl.hostname;

    if (action) {
      try { actionHost = new URL(decodeHtmlEntities(action), baseUrl).hostname; }
      catch { actionHost = null; }
    }

    const inputs = [...content.matchAll(/<input\b([^>]*)>/gi)].map((match) => match[1] ?? "");
    const hasPasswordField = inputs.some((input) =>
      (readAttribute(input, "type") ?? "").toLowerCase() === "password",
    );
    const hasOtpField = inputs.some((input) => {
      const identity = [
        readAttribute(input, "name"),
        readAttribute(input, "id"),
        readAttribute(input, "autocomplete"),
        readAttribute(input, "placeholder"),
      ].filter(Boolean).join(" ").toLowerCase();
      return /otp|one.?time|verification.?code|auth.?code|ma.?xac.?thuc|ma.?otp/.test(identity);
    });

    const method = (readAttribute(attributes, "method") ?? "get").toLowerCase();
    forms.push({
      method: method === "get" ? "get" : method === "post" ? "post" : "other",
      actionHost,
      externalAction: !!actionHost && actionHost.toLowerCase() !== baseUrl.hostname.toLowerCase(),
      hasPasswordField,
      hasOtpField,
    });
  }

  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(html);
  let visible = bodyMatch?.[1] ?? html;
  visible = visible
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|iframe|object|embed|canvas)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<input\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  const text = decodeHtmlEntities(visible).replace(/\s+/g, " ").trim().slice(0, MAX_TEXT_CHARS);

  return { title, description, text, forms };
}

function decodeHtmlBody(body: Buffer, contentType: string): string {
  const charset = /charset\s*=\s*["']?([^;"'\s]+)/i.exec(contentType)?.[1]?.toLowerCase();
  const supported = charset && ["utf-8", "utf8", "windows-1252", "iso-8859-1"].includes(charset)
    ? charset
    : "utf-8";
  try {
    return new TextDecoder(supported).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}

function resultBase(inputHost: string | null): WebsiteFetchResult {
  return {
    status: "unavailable",
    host: inputHost,
    finalHost: null,
    httpStatus: null,
    contentType: null,
    title: null,
    description: null,
    text: "",
    forms: [],
    redirects: 0,
    errorCode: null,
  };
}

/**
 * Fetch HTML tĩnh với SSRF defenses:
 * - chỉ HTTP/HTTPS trên cổng chuẩn;
 * - DNS phải resolve hoàn toàn về IP public, sau đó ghim socket vào IP đã kiểm tra;
 * - kiểm tra lại mọi redirect và không cho HTTPS downgrade xuống HTTP;
 * - GET-only, không cookie/auth, không chạy JavaScript, giới hạn thời gian/header/body.
 */
export async function fetchWebsite(input: string): Promise<WebsiteFetchResult> {
  let initialHost: string | null = null;
  let redirects = 0;

  try {
    let current = normalizeWebsiteUrl(input);
    initialHost = stripIpv6Brackets(current.hostname);

    while (true) {
      const hostname = stripIpv6Brackets(current.hostname);
      const address = await resolvePublicAddress(hostname);
      const response = await requestOnce(current, address);
      const contentTypeHeader = response.headers["content-type"];
      const contentType = Array.isArray(contentTypeHeader)
        ? contentTypeHeader[0] ?? null
        : contentTypeHeader ?? null;
      const encodingHeader = response.headers["content-encoding"];
      const contentEncoding = Array.isArray(encodingHeader)
        ? encodingHeader[0]
        : encodingHeader;

      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        const locationHeader = response.headers.location;
        const location = Array.isArray(locationHeader) ? locationHeader[0] : locationHeader;
        if (!location) throw new WebsiteFetchError("REDIRECT_WITHOUT_LOCATION");
        if (redirects >= MAX_REDIRECTS) throw new WebsiteFetchError("REDIRECT_LIMIT");

        let next: URL;
        try { next = normalizeWebsiteUrl(new URL(location, current).toString()); }
        catch (error) {
          if (error instanceof WebsiteFetchError) throw error;
          throw new WebsiteFetchError("INVALID_REDIRECT_TARGET");
        }
        if (current.protocol === "https:" && next.protocol !== "https:") {
          throw new WebsiteFetchError("HTTPS_DOWNGRADE_BLOCKED");
        }
        current = next;
        redirects++;
        continue;
      }

      const finalHost = stripIpv6Brackets(current.hostname);
      if (response.statusCode < 200 || response.statusCode >= 300) {
        return {
          ...resultBase(initialHost),
          status: "http_error",
          finalHost,
          httpStatus: response.statusCode,
          contentType,
          redirects,
          errorCode: "HTTP_STATUS_NOT_SUCCESS",
        };
      }

      const mediaType = (contentType ?? "").split(";")[0]?.trim().toLowerCase();
      if (mediaType !== "text/html" && mediaType !== "application/xhtml+xml") {
        return {
          ...resultBase(initialHost),
          status: "not_html",
          finalHost,
          httpStatus: response.statusCode,
          contentType,
          redirects,
          errorCode: "CONTENT_TYPE_NOT_HTML",
        };
      }

      if (contentEncoding && contentEncoding.toLowerCase() !== "identity") {
        throw new WebsiteFetchError("COMPRESSED_RESPONSE_NOT_SUPPORTED");
      }

      const html = decodeHtmlBody(response.body, contentType ?? "");
      const summary = parseHtmlWebsiteSummary(html, current.toString());

      return {
        status: "fetched",
        host: initialHost,
        finalHost,
        httpStatus: response.statusCode,
        contentType: mediaType,
        title: summary.title,
        description: summary.description,
        text: summary.text,
        forms: summary.forms,
        redirects,
        errorCode: null,
      };
    }
  } catch (error) {
    const code = errorCode(error);
    const status: WebsiteFetchStatus =
      code === "HTML_TOO_LARGE"
        ? "too_large"
        : [
            "INVALID_URL",
            "UNSUPPORTED_PROTOCOL",
            "URL_CREDENTIALS_NOT_ALLOWED",
            "NON_PUBLIC_HOSTNAME",
            "NON_STANDARD_PORT",
            "NON_PUBLIC_IP",
            "DNS_RESOLVED_TO_NON_PUBLIC_IP",
            "DNS_NO_PUBLIC_ADDRESS",
            "REDIRECT_LIMIT",
            "HTTPS_DOWNGRADE_BLOCKED",
          ].includes(code)
          ? "blocked"
          : "unavailable";

    return {
      ...resultBase(initialHost),
      status,
      redirects,
      errorCode: code,
    };
  }
}