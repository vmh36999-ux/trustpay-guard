
import { urlStaticSignals } from "@/lib/rules/url";

const cases = [
    // 5 domain chính thức
    {
        url: "https://www.vietcombank.com.vn",
        expected: "official",
    },
    {
        url: "https://login.vietcombank.com.vn",
        expected: "official",
    },
    {
        url: "https://techcombank.com",
        expected: "official",
    },
    {
        url: "https://tpb.vn",
        expected: "official",
    },
    {
        url: "https://momo.vn",
        expected: "official",
    },

    // 5 domain giả lập
    {
        url: "https://vietcombank.com.vn.fake-site.example",
        expected: "spoof",
    },
    {
        url: "https://vcb-login.example",
        expected: "spoof",
    },
    {
        url: "https://mbbank-support.example",
        expected: "spoof",
    },
    {
        url: "https://tpb-wallet.example",
        expected: "spoof",
    },
    {
        url: "https://ghn-vanchuyen.example",
        expected: "spoof",
    },
] as const;

let passed = 0;

for (const test of cases) {
    const signals = urlStaticSignals(test.url);

    const official = signals.some((signal) =>
        signal.text.includes("tên miền chính thức"),
    );

    const suspicious = signals.some(
        (signal) => signal.level === "suspicious",
    );

    const dangerous = signals.some(
        (signal) => signal.level === "dangerous",
    );

    const valid =
        test.expected === "official"
            ? official && !dangerous
            : !official && suspicious && !dangerous;

    if (valid) passed++;

    console.log(
        `${valid ? "PASS" : "FAIL"} | ${test.expected.padEnd(8)} | ${test.url}`,
    );

    if (!valid) {
        console.log("  Signals:", signals);
    }
}

console.log(`\nRESULT: ${passed}/${cases.length} passed`);

if (passed !== cases.length) {
    process.exitCode = 1;
}
