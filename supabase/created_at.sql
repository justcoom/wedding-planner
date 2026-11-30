-- Стабильный порядок карточек: новые записи должны показываться первыми.
-- created_at заполняется автоматически; существующим строкам проставится время миграции.
-- Запустить в SQL Editor.

alter table public.tables      add column if not exists created_at timestamptz not null default now();
alter table public.guests      add column if not exists created_at timestamptz not null default now();
alter table public.menu_items  add column if not exists created_at timestamptz not null default now();
alter table public.timeline    add column if not exists created_at timestamptz not null default now();
alter table public.tasks       add column if not exists created_at timestamptz not null default now();
alter table public.contractors add column if not exists created_at timestamptz not null default now();
alter table public.settings    add column if not exists created_at timestamptz not null default now();
