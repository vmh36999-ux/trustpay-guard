-- =========================================================
-- TrustPay Guard - RAG Knowledge Base
-- Embedding model: nomic-embed-text
-- Vector dimensions: 768
-- =========================================================

-- 1. Enable pgvector
create extension if not exists vector with schema extensions;

-- 2. Create Knowledge Base table
create table if not exists public.rag_documents (
    id uuid primary key default gen_random_uuid(),

    slug text not null unique,
    title text not null,
    content text not null,

    category text not null,
    source_name text not null,
    source_url text,
    verified_at timestamptz,

    trust_level text not null default 'internal',
    status text not null default 'draft',

    embedding extensions.vector(768) not null,

    metadata jsonb not null default '{}'::jsonb,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint rag_documents_slug_format
        check (slug ~ '^[a-z0-9-]+$'),

    constraint rag_documents_title_not_empty
        check (char_length(trim(title)) > 0),

    constraint rag_documents_content_length
        check (
            char_length(trim(content)) > 0
            and char_length(content) <= 8000
        ),

    constraint rag_documents_category_check
        check (
            category in (
                'job_scam',
                'impersonation',
                'phishing',
                'otp_safety',
                'investment_scam',
                'fake_payment',
                'general_safety'
            )
        ),

    constraint rag_documents_trust_level_check
        check (
            trust_level in (
                'official',
                'verified_case',
                'internal'
            )
        ),

    constraint rag_documents_status_check
        check (
            status in (
                'draft',
                'published',
                'archived'
            )
        ),

    constraint rag_documents_source_url_check
        check (
            source_url is null
            or source_url ~ '^https://'
        ),

    constraint rag_documents_metadata_object
        check (jsonb_typeof(metadata) = 'object')
);

-- 3. Index category and status filters
create index if not exists rag_documents_category_status_idx
    on public.rag_documents (category, status);

-- 4. Vector similarity index: cosine distance
create index if not exists rag_documents_embedding_hnsw_idx
    on public.rag_documents
    using hnsw (embedding extensions.vector_cosine_ops)
    with (
        m = 16,
        ef_construction = 64
    );

-- 5. Automatically update updated_at
create or replace function public.touch_rag_documents_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists rag_documents_updated_at
    on public.rag_documents;

create trigger rag_documents_updated_at
before update on public.rag_documents
for each row
execute function public.touch_rag_documents_updated_at();

-- 6. RPC: semantic search
create or replace function public.match_rag_documents(
    query_embedding extensions.vector(768),
    match_threshold double precision default 0.62,
    match_count integer default 4,
    filter_category text default null
)
returns table (
    id uuid,
    slug text,
    title text,
    content text,
    category text,
    source_name text,
    source_url text,
    verified_at timestamptz,
    trust_level text,
    similarity double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $function$
    select
        d.id,
        d.slug,
        d.title,
        d.content,
        d.category,
        d.source_name,
        d.source_url,
        d.verified_at,
        d.trust_level,
        (
            1 - (d.embedding <=> query_embedding)
        )::double precision as similarity

    from public.rag_documents d

    where
        d.status = 'published'

        and (
            filter_category is null
            or d.category = filter_category
        )

        and coalesce(match_threshold, 0.62)
            between 0 and 1

        and (
            1 - (d.embedding <=> query_embedding)
        ) >= coalesce(match_threshold, 0.62)

    order by d.embedding <=> query_embedding

    limit least(
        greatest(coalesce(match_count, 4), 1),
        8
    );
$function$;

-- 7. Enable RLS
alter table public.rag_documents
    enable row level security;

-- No direct access for browser clients
revoke all on table public.rag_documents
    from anon, authenticated;

-- Server-side service role only
grant all on table public.rag_documents
    to service_role;

-- Restrict RPC execution
revoke all on function public.match_rag_documents(
    extensions.vector,
    double precision,
    integer,
    text
) from public, anon, authenticated;

grant execute on function public.match_rag_documents(
    extensions.vector,
    double precision,
    integer,
    text
) to service_role;

comment on table public.rag_documents is
    'Curated TrustPay Guard Knowledge Base. User scan content must never be ingested.';

comment on column public.rag_documents.embedding is
    '768-dimensional embedding generated by Ollama nomic-embed-text.';
