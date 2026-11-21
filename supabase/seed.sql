-- Chạy SAU khi đã tạo 3 tài khoản demo trong Supabase Auth.
-- 1) Gán quyền:
update public.profiles set role = 'seller' where display_name = 'demo.seller';
update public.profiles set role = 'admin'  where display_name = 'demo.admin';

-- 2) TODO(P6): tạo báo cáo cộng đồng mẫu. Cần ≥ 3 reporter khác nhau để một STK mẫu ra mức "dangerous".
--    Cách làm: tạo thêm vài user demo (reporter1..3) rồi insert reports với target_hash = sha256(SALT:account:<STK mẫu>).
--    Có thể dùng script: npx tsx scripts/seed-reports.ts (tự viết, dùng hashTarget() trong lib/rules/account.ts).

-- 3) TODO(P8): chèn vài scans mẫu 7–14 ngày gần nhất để dashboard có dữ liệu khi quay video.
