
import { describe, expect, it } from "vitest";

import {
    readRequestBodyLimited,
    RequestBodyTooLargeError,
} from "@/lib/requestBody";

function makeStreamRequest(
    chunks: Uint8Array[],
    headers?: HeadersInit,
): Request {
    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            for (const chunk of chunks) {
                controller.enqueue(chunk);
            }

            controller.close();
        },
    });

    return new Request("http://localhost/upload", {
        method: "POST",
        headers,
        body: stream,
        duplex: "half",
    } as RequestInit);
}

describe("readRequestBodyLimited", () => {
    it("đọc body khi dung lượng nằm trong giới hạn", async () => {
        const request = makeStreamRequest([
            new Uint8Array([1, 2]),
            new Uint8Array([3, 4]),
        ]);

        const result = await readRequestBodyLimited(request, 4);

        expect(Array.from(result)).toEqual([1, 2, 3, 4]);
    });

    it("từ chối body vượt giới hạn khi đọc stream", async () => {
        const request = makeStreamRequest([
            new Uint8Array([1, 2, 3]),
            new Uint8Array([4, 5, 6]),
        ]);

        await expect(
            readRequestBodyLimited(request, 5),
        ).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    });

    it("từ chối sớm khi Content-Length vượt giới hạn", async () => {
        const request = makeStreamRequest(
            [new Uint8Array([1])],
            { "Content-Length": "100" },
        );

        await expect(
            readRequestBodyLimited(request, 10),
        ).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    });

    it("trả về mảng rỗng khi request không có body", async () => {
        const request = new Request(
            "http://localhost/upload",
            { method: "POST" },
        );

        const result = await readRequestBodyLimited(request, 100);

        expect(result).toEqual(new Uint8Array(0));
    });
});
