
type ResultSkeletonProps = {
    message: string;
    onCancel?: () => void;
};

export default function ResultSkeleton({
    message,
    onCancel,
}: ResultSkeletonProps) {
    return (
        <section
            className="space-y-4"
            aria-busy="true"
            aria-live="polite"
            role="status"
        >
            <div className="h-16 animate-pulse rounded-2xl bg-slate-200" />

            <div className="h-6 w-3/4 animate-pulse rounded bg-slate-200" />

            <div className="card space-y-3">
                <div className="h-5 w-24 animate-pulse rounded bg-slate-200" />

                <div className="h-4 w-full animate-pulse rounded bg-slate-100" />

                <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
            </div>

            <p className="text-center text-slate-600">
                {message}
            </p>

            {onCancel && (
                <div className="text-center">
                    <button
                        type="button"
                        className="btn-ghost"
                        onClick={onCancel}
                    >
                        Hủy kiểm tra
                    </button>
                </div>
            )}
        </section>
    );
}
