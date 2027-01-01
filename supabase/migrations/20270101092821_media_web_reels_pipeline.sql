alter table public.media_instagram_connections
  add column if not exists auth_mode text not null default 'unified_login';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.media_instagram_connections'::regclass
      and conname = 'media_instagram_connections_auth_mode_check'
  ) then
    alter table public.media_instagram_connections
      add constraint media_instagram_connections_auth_mode_check
      check (auth_mode in ('instagram_login','facebook_login','unified_login'));
  end if;
end $$;

create table if not exists public.media_instagram_video_distributions (
  id uuid primary key default gen_random_uuid(),
  article_id text not null unique,
  article_title text not null,
  article_url text not null,
  video_url text not null,
  storage_path text not null,
  caption text not null default '',
  hashtags text not null default '',
  share_to_feed boolean not null default true,
  status text not null default 'queued'
    check (status in ('queued','processing','ready','publishing','published','failed','needs_review')),
  instagram_creation_id text,
  instagram_media_id text,
  instagram_permalink text,
  error_message text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists media_instagram_video_distributions_status_idx
  on public.media_instagram_video_distributions(status, updated_at desc);

alter table public.media_instagram_video_distributions enable row level security;
revoke all on public.media_instagram_video_distributions from anon, authenticated;

create or replace function public.media_instagram_mark_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (old.title, old.summary, old.body, old.cover_image_url, old.status, old.is_active)
     is distinct from
     (new.title, new.summary, new.body, new.cover_image_url, new.status, new.is_active) then
    update public.media_instagram_distributions
       set status = 'needs_review',
           error_message = 'Artikel berubah setelah konten Instagram dibuat. Tinjau ulang sebelum publikasi berikutnya.',
           updated_at = now()
     where article_id = new.id
       and status <> 'publishing';

    update public.media_instagram_video_distributions
       set status = 'needs_review',
           error_message = 'Artikel berubah setelah video Reels dibuat. Tinjau ulang sebelum publikasi berikutnya.',
           updated_at = now()
     where article_id = new.id
       and status not in ('publishing','published');
  end if;
  return new;
end;
$$;
