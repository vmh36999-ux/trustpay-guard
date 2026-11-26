
import { describe, expect, it } from "vitest";

import {
    analysisJsonSchema,
    billAnalysisJsonSchema,
    EXTRACTED_FIELD_KEYS,
} from "@/lib/ai/schema";

describe("Bill JSON Schema", () => {
    it("BILL-SCHEMA-01: schema chung không bắt buộc extracted", () => {
        expect(analysisJsonSchema.required).not.toContain(
            "extracted",
        );
    });

    it("BILL-SCHEMA-02: schema Bill bắt buộc extracted", () => {
        expect(billAnalysisJsonSchema.required).toContain(
            "extracted",
        );
    });

    it("BILL-SCHEMA-03: yêu cầu đủ 7 trường giao dịch và 2 danh sách trạng thái", () => {
        expect(
            billAnalysisJsonSchema.properties.extracted.required,
        ).toEqual([
            ...EXTRACTED_FIELD_KEYS,
            "unreadable_fields",
            "not_detected_fields",
        ]);
    });

    it("BILL-SCHEMA-04: vẫn giữ các trường kết quả chung", () => {
        expect(billAnalysisJsonSchema.required).toContain(
            "risk_level",
        );

        expect(billAnalysisJsonSchema.required).toContain(
            "headline",
        );

        expect(billAnalysisJsonSchema.required).toContain(
            "limitations",
        );
    });
});
