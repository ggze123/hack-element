-- ThanFai Community Posts & Pending Queue (Supabase Postgres + Storage)
-- Run this SQL in Supabase SQL Editor or via Supabase CLI migrations.

create table if not exists public.community_posts (
  id text primary key,
  external_id text unique,
  status text not null check (status in ('pending', 'approved', 'rejected')),
  source_kind text not null check (source_kind in ('manual', 'apify', 'facebook_webhook')),
  era text not null default 'live',
  category text not null check (category in ('fire', 'dust')),
  fire_type text not null,
  title_th text not null,
  summary_th text not null,
  detail_paragraphs_th jsonb not null default '[]'::jsonb,
  safety_lesson_th text not null,
  display_date_th text not null,
  year_be integer not null,
  sort_timestamp_ms bigint not null,
  place_label_th text not null,
  geo_code text,
  source_name_th text not null,
  source_url text,
  images jsonb not null default '[]'::jsonb,
  draft_text text,
  ai_enriched boolean not null default false,
  compliance_flagged boolean not null default false,
  flag_reason_th text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_community_posts_status_sort
  on public.community_posts (status, sort_timestamp_ms desc);

-- Lock down direct anon/client access; Next.js API routes use SUPABASE_SERVICE_ROLE_KEY.
alter table public.community_posts enable row level security;

-- Public storage bucket for compressed community post photos (max 2 MB, image MIME types only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-images',
  'community-images',
  true,
  2097152,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public read access for community-images'
  ) then
    create policy "Public read access for community-images"
      on storage.objects
      for select
      to public
      using (bucket_id = 'community-images');
  end if;
end
$$;
