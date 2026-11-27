-- P7: Extend Family Mode with transaction context and verification evidence.
-- Keep existing statuses and fields for backward compatibility.

ALTER TABLE public.family_requests
ADD COLUMN IF NOT EXISTS context JSONB NOT NULL DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS verification_method TEXT,
ADD COLUMN IF NOT EXISTS verification_checks JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Restrict verification methods to supported values.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'family_verification_method_check'
          AND conrelid = 'public.family_requests'::regclass
    ) THEN
        ALTER TABLE public.family_requests
        ADD CONSTRAINT family_verification_method_check
        CHECK (
            verification_method IS NULL
            OR verification_method IN (
                'official_website',
                'official_phone',
                'official_app',
                'official_email',
                'in_person',
                'other'
            )
        );
    END IF;
END $$;

COMMENT ON COLUMN public.family_requests.context IS
'Masked transaction context supplied by the requester';

COMMENT ON COLUMN public.family_requests.verification_method IS
'Independent verification channel selected by the family responder';

COMMENT ON COLUMN public.family_requests.verification_checks IS
'Checklist evidence completed by the family responder';