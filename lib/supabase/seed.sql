
-- ============================================================
-- TRUSTPAY GUARD - SEED DATA
-- P8: ADMIN DASHBOARD
-- ============================================================
-- LƯU Ý:
-- - Chạy sau khi đã tạo tài khoản demo trong Supabase Auth.
-- - Tài khoản demo.admin và demo.seller được gán role tương ứng.
-- - Dữ liệu scans bên dưới là DỮ LIỆU MÔ PHỎNG.
-- - Không phải lượt quét thật của người dùng.
-- - Chạy lại trong cùng ngày không tạo bản ghi trùng.
-- ============================================================


-- 1. GÁN ROLE CHO TÀI KHOẢN DEMO
UPDATE public.profiles
SET role = 'seller'
WHERE display_name = 'demo.seller';

UPDATE public.profiles
SET role = 'admin'
WHERE display_name = 'demo.admin';


-- 2. DỮ LIỆU SCANS MẪU CHO P8
-- 14 ngày gần nhất.
-- 7 bản ghi mỗi ngày.
-- Tổng cộng 98 bản ghi.
-- user_id = NULL vì đây là dữ liệu mô phỏng.


WITH day_offsets AS (
    SELECT generate_series(0, 13) AS day_offset
),

scenarios AS (
    SELECT *
    FROM (
        VALUES
            (
                1,
                'text',
                'dangerous',
                'impersonate_bank',
                0.96::numeric,
                1
            ),
            (
                2,
                'url',
                'dangerous',
                'phishing',
                0.98::numeric,
                3
            ),
            (
                3,
                'bill',
                'suspicious',
                'fake_payment',
                0.88::numeric,
                5
            ),
            (
                4,
                'text',
                'suspicious',
                'impersonate_police',
                0.93::numeric,
                7
            ),
            (
                5,
                'account',
                'suspicious',
                'investment_scam',
                0.87::numeric,
                9
            ),
            (
                6,
                'url',
                'suspicious',
                'job_scam',
                0.82::numeric,
                11
            ),
            (
                7,
                'bill',
                'safe',
                NULL,
                0.90::numeric,
                13
            )
    ) AS s(
        sample_no,
        kind,
        risk_level,
        scam_type,
        confidence,
        hour_offset
    )
),

demo_rows AS (
    SELECT
        -- ID xác định để chạy seed nhiều lần không nhân bản dữ liệu.
        md5(
            'trustpay-guard-p8-demo:'
            || current_date::text
            || ':'
            || d.day_offset::text
            || ':'
            || s.sample_no::text
        )::uuid AS id,

        NULL::uuid AS user_id,

        s.kind,
        s.risk_level,
        s.scam_type,
        s.confidence,

        -- Đánh dấu rõ đây là dữ liệu demo.
        -- Giữ signals ở dạng JSON array tương thích schema hiện tại.
        jsonb_build_array(
            'DEMO_SEED_P8',
            'DỮ LIỆU MẪU - KHÔNG PHẢI LƯỢT QUÉT THẬT'
        ) AS signals,

        (
            LEAST(
                date_trunc('day', now())
                    + make_interval(hours => s.hour_offset),
                now()
            )
            - make_interval(days => d.day_offset)
        ) AS created_at

    FROM day_offsets d
    CROSS JOIN scenarios s
)

INSERT INTO public.scans (
    id,
    user_id,
    kind,
    risk_level,
    scam_type,
    confidence,
    signals,
    created_at
)
SELECT
    id,
    user_id,
    kind,
    risk_level,
    scam_type,
    confidence,
    signals,
    created_at
FROM demo_rows

ON CONFLICT (id)
DO UPDATE SET
    user_id = EXCLUDED.user_id,
    kind = EXCLUDED.kind,
    risk_level = EXCLUDED.risk_level,
    scam_type = EXCLUDED.scam_type,
    confidence = EXCLUDED.confidence,
    signals = EXCLUDED.signals,
    created_at = EXCLUDED.created_at;


-- 3. TODO(P6): community reports demo
-- Cần tối thiểu 3 reporter khác nhau để một STK mẫu
-- có thể đạt mức dangerous.


-- ============================================================
-- END P8 SEED
-- ============================================================
