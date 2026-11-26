
"use client";

import { useEffect, useState } from "react";

import type { ErrorInfo } from "@/lib/errors";

type ErrorPanelProps = {
    error: ErrorInfo;
    onRetry?: () => void;
};

export default function ErrorPanel({
    error,
    onRetry,
}: ErrorPanelProps) {
    const [wait, setWait] = useState(
        error.retryAfter ?? 0,
    );

    useEffect(() => {
        const seconds = error.retryAfter ?? 0;

        setWait(seconds);

        if (seconds <= 0) {
            return;
        }

        const deadline = Date.now() + seconds * 1000;

        const id = setInterval(() => {
            setWait(
                Math.max(
                    0,
                    Math.ceil((deadline - Date.now()) / 1000),
                ),
            );
        }, 500);

        return () => {
            clearInterval(id);
        };
    }, [error]);

    return (
        <div
            role="alert"
            className="space-y-3 rounded-2xl border-2 border-danger bg-danger-bg p-4 text-danger"
        >
            <p className="text-lg font-semibold">
                {error.message}
            </p>

            {error.canRetry && onRetry && (
                <button
                    type="button"
                    className="btn-primary"
                    disabled={wait > 0}
                    onClick={onRetry}
                >
                    {wait > 0
                        ? `Thử lại sau ${wait} giây`
                        : "Thử lại"}
                </button>
            )}
        </div>
    );
}
