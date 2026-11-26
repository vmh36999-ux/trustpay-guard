
"use client";

import { useEffect, useState } from "react";

/**
 * Trả về số mili giây đã trôi qua kể từ khi loading bắt đầu.
 * Khi loading kết thúc, giá trị trở về 0.
 */
export function useElapsed(active: boolean): number {
    const [ms, setMs] = useState(0);

    useEffect(() => {
        if (!active) {
            setMs(0);
            return;
        }

        const startedAt = Date.now();

        setMs(0);

        const id = setInterval(() => {
            setMs(Date.now() - startedAt);
        }, 500);

        return () => {
            clearInterval(id);
        };
    }, [active]);

    return ms;
}
