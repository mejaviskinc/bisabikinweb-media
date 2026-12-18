-- Instagram distribution for Media Web. Existing article records remain untouched.
create table if not exists public.media_instagram_oauth_states (
  state text primary key,
  admin_user_id uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists media_instagram_oauth_states_expiry_idx on public.media_instagram_oauth_states(expires_at);

create table if not exists public.media_instagram_connections (
  id smallint primary key default 1 check (id = 1),
  page_id text not null,
  page_name text not null,
  instagram_user_id text not null,
  instagram_username text not null,
  page_access_token text not null,
  user_token_expires_at timestamptz,
  connected_by uuid,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.media_instagram_distributions (
  id uuid primary key default gen_random_uuid(),
  article_id text not null unique,
  article_title text not null,
  article_url text not null,
  caption text not null default '',
  hashtags text not null default '',
  slide_urls jsonb not null default '[]'::jsonb check (jsonb_typeof(slide_urls) = 'array'),
  status text not null default 'draft' check (status in ('draft','queued','publishing','published','failed','needs_review')),
  instagram_creation_id text,
  instagram_media_id text,
  instagram_permalink text,
  error_message text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists media_instagram_distributions_status_idx on public.media_instagram_distributions(status,updated_at desc);

alter table public.media_instagram_oauth_states enable row level security;
alter table public.media_instagram_connections enable row level security;
alter table public.media_instagram_distributions enable row level security;
revoke all on public.media_instagram_oauth_states from anon, authenticated;
revoke all on public.media_instagram_connections from anon, authenticated;
revoke all on public.media_instagram_distributions from anon, authenticated;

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
  end if;
  return new;
end;
$$;
drop trigger if exists media_instagram_article_review_trigger on public.media_articles;
create trigger media_instagram_article_review_trigger
after update on public.media_articles
for each row execute function public.media_instagram_mark_review();

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('instagram-carousel','instagram-carousel',true,8388608,array['image/jpeg'])
on conflict (id) do update set public=true,file_size_limit=8388608,allowed_mime_types=array['image/jpeg'];

drop policy if exists "Instagram carousel public read" on storage.objects;
create policy "Instagram carousel public read" on storage.objects
for select to anon, authenticated using (bucket_id = 'instagram-carousel');

drop policy if exists "Instagram carousel admin upload" on storage.objects;
create policy "Instagram carousel admin upload" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'instagram-carousel'
  and exists (
    select 1 from public.bbweb_admin_allowlist a
    where lower(a.email) = lower((select auth.jwt() ->> 'email'))
  )
);
\nrevoke all on function public.media_instagram_mark_review() from public, anon, authenticated;\n