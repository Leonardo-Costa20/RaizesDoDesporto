-- ============================================================================
-- Raízes do Desporto — esquema da base de dados (Supabase / PostgreSQL)
-- Execute este ficheiro no SQL Editor do Supabase.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Artigos (notícias e reportagens)
-- ----------------------------------------------------------------------------
create table if not exists public.articles (
  id text primary key,
  title text not null,
  summary text not null default '',
  content text not null,
  type text not null check (type in ('noticia', 'reportagem')),
  category text not null default '',
  author text not null default 'Redação Raízes do Desporto',
  image text not null default '',
  video text not null default '',
  featured boolean not null default false,
  status text not null default 'draft' check (status in ('published', 'draft')),
  published_at timestamptz,
  views integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists articles_status_published_at_idx
  on public.articles (status, published_at desc);

-- ----------------------------------------------------------------------------
-- Contas de administração
-- ----------------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  password_hash text not null,
  password_salt text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists users_email_lower_key
  on public.users (lower(email));
create unique index if not exists users_name_lower_key
  on public.users (lower(name));

-- ----------------------------------------------------------------------------
-- Sessões de administração (cookie HttpOnly)
-- ----------------------------------------------------------------------------
create table if not exists public.sessions (
  token text primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists sessions_user_id_idx on public.sessions (user_id);
create index if not exists sessions_expires_at_idx on public.sessions (expires_at);

-- ----------------------------------------------------------------------------
-- Secções definidas pelos administradores
-- ----------------------------------------------------------------------------
create table if not exists public.sections (
  name text primary key,
  created_at timestamptz not null default now()
);

create unique index if not exists sections_name_lower_key
  on public.sections (lower(name));

-- ----------------------------------------------------------------------------
-- Emails autorizados a criar conta
-- ----------------------------------------------------------------------------
create table if not exists public.allowed_emails (
  email text primary key,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Segurança (RLS)
-- O servidor usa a SERVICE ROLE KEY, que ignora RLS.
-- Sem políticas públicas, as chaves anon/authenticated não conseguem ler nem
-- escrever nestas tabelas.
-- ----------------------------------------------------------------------------
alter table public.articles enable row level security;
alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.sections enable row level security;
alter table public.allowed_emails enable row level security;

-- ----------------------------------------------------------------------------
-- Storage para imagens de capa (bucket público "uploads")
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do update set public = true;

drop policy if exists "Leitura pública do bucket uploads" on storage.objects;
create policy "Leitura pública do bucket uploads"
  on storage.objects for select
  using (bucket_id = 'uploads');

-- ============================================================================
-- Exemplo: autorizar o primeiro administrador a criar conta
-- Substitua pelo seu email e execute (ou faça-o no Table Editor):
--
-- insert into public.allowed_emails (email)
-- values ('o.seu@email.pt')
-- on conflict (email) do nothing;
-- ============================================================================
