
import { textSignals } from "../lib/rules/text";

const cases = [
    {
        name: "Nhập OTP trong app ngân hàng",
        text: "Vui lòng nhập mã OTP vào ứng dụng ngân hàng để xác nhận giao dịch.",
        expectedDanger: false,
    },
    {
        name: "Cảnh báo không chia sẻ OTP",
        text: "Không chia sẻ OTP cho bất kỳ ai, kể cả người tự xưng là ngân hàng.",
        expectedDanger: false,
    },
    {
        name: "Thông báo OTP hợp lệ",
        text: "Mã OTP 123456 dùng để xác nhận giao dịch. Không cung cấp mã này cho bất kỳ ai.",
        expectedDanger: false,
    },
    {
        name: "Người gọi yêu cầu đọc OTP",
        text: "Nhân viên ngân hàng yêu cầu bạn đọc mã OTP qua điện thoại.",
        expectedDanger: true,
    },
    {
        name: "Yêu cầu gửi OTP qua Zalo",
        text: "Gửi mã OTP cho nhân viên qua Zalo để mở khóa tài khoản.",
        expectedDanger: true,
    },
];

let passed = 0;

for (const item of cases) {
    const signals = textSignals(item.text);
    const actualDanger = signals.some(
        (signal) => signal.level === "dangerous",
    );

    const ok = actualDanger === item.expectedDanger;

    if (ok) passed++;

    console.log(
        `${ok ? "PASS" : "FAIL"} | ${item.name} | expected=${item.expectedDanger}, actual=${actualDanger}`,
    );

    if (!ok) console.log("Signals:", signals);
}

console.log(`RESULT: ${passed}/${cases.length} passed`);

if (passed !== cases.length) {
    process.exitCode = 1;
}
