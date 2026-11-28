-- Схема планировщика свадьбы
-- Запустить: Supabase Dashboard → SQL Editor → New query → вставить целиком → Run

-- Столы (создаём первыми: на них ссылается guests)
create table if not exists public.tables (
  id         uuid primary key default gen_random_uuid(),
  number     int  not null,
  title      text not null default '',
  capacity   int  not null default 8,
  updated_at timestamptz not null default now()
);

-- Гости
create table if not exists public.guests (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default '',
  category   text not null default 'local',      -- local | out  (местные / иногородние)
  status     text not null default 'invited',    -- invited | confirmed | declined
  salad      text not null default '',
  main_dish  text not null default '',
  table_id   uuid references public.tables(id) on delete set null,
  notes      text not null default '',
  updated_at timestamptz not null default now()
);

-- Позиции банкетного меню
create table if not exists public.menu_items (
  id         uuid primary key default gen_random_uuid(),
  section    text not null default '',            -- Фуршет / Стол молодожёнов / ...
  name       text not null default '',
  qty        numeric not null default 1,
  price      numeric not null default 0,
  note       text not null default '',
  updated_at timestamptz not null default now()
);

-- Тайминг
create table if not exists public.timeline (
  id         uuid primary key default gen_random_uuid(),
  time       text not null default '',            -- '16:00'
  action     text not null default '',
  owner      text not null default '',
  updated_at timestamptz not null default now()
);

-- Задачи
create table if not exists public.tasks (
  id         uuid primary key default gen_random_uuid(),
  title      text not null default '',
  assignee   text not null default '',
  done       boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Настройки мероприятия (одна строка, id = 1)
create table if not exists public.settings (
  id              int primary key default 1,
  event_name      text not null default 'Наша свадьба',
  event_date      text not null default '',
  service_percent numeric not null default 15,
  person_count    int not null default 46,
  extras          jsonb not null default '[]'::jsonb,  -- [{id, title, amount}]
  updated_at      timestamptz not null default now()
);

-- RLS: пока без авторизации — полный доступ для анонимного ключа.
-- На этапе добавления входа по magic link политики заменяются на per-user.
alter table public.tables     enable row level security;
alter table public.guests     enable row level security;
alter table public.menu_items enable row level security;
alter table public.timeline   enable row level security;
alter table public.tasks      enable row level security;
alter table public.settings   enable row level security;

do $$
declare t text;
begin
  foreach t in array array['tables','guests','menu_items','timeline','tasks','settings'] loop
    execute format('drop policy if exists "anon full access" on public.%I', t);
    execute format('create policy "anon full access" on public.%I for all to anon using (true) with check (true)', t);
  end loop;
end $$;
