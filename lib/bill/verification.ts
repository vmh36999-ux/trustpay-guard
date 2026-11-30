
/**
 * Trạng thái xác minh giao dịch bill.
 *
 * Chỉ được chuyển sang verified khi có xác nhận
 * từ nguồn chính thức như ngân hàng hoặc ví điện tử.
 */
export type BillVerification = {
    status: "unverified";
    provider: null;
    checkedAt: null;
    message: string;
};

export const BILL_VERIFICATION_UNVERIFIED: BillVerification = {
    status: "unverified",
    provider: null,
    checkedAt: null,
    message:
        "Chưa xác minh được giao dịch với ngân hàng hoặc ví điện tử. Ảnh bill không chứng minh tiền đã vào tài khoản.",
};
