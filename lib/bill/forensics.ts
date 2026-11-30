
import type { ImageForensicsReport } from "@/lib/rules/image-forensics";
import type { ElaAnalysis } from "@/lib/rules/image-ela";

export type BillForensicsResponse = {
    status: "analyzed" | "unavailable" | "error";
    report: ImageForensicsReport | null;
    ela: ElaAnalysis;
    message: string;
};
