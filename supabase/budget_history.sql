-- Бюджет (подрядчики) + журнал изменений для истории/откатов
-- Запустить: Supabase Dashboard → SQL Editor → Run

-- Подрядчики
create table if not exists public.contractors (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default '',
  category   text not null default 'Прочее',
  total      numeric not null default 0,   -- полная стоимость
  paid       numeric not null default 0,   -- внесено
  contact    text not null default '',
  notes      text not null default '',
  updated_at timestamptz not null default now()
);

-- Журнал изменений
create table if not exists public.changes_log (
  id         bigint generated always as identity primary key,
  entity     text not null,
  entity_id  text,
  op         text not null,                -- INSERT | UPDATE | DELETE
  old_data   jsonb,
  new_data   jsonb,
  created_at timestamptz not null default now()
);

-- Триггер: пишет в журнал старое/новое состояние строки при любом изменении
create or replace function public.log_change() returns trigger
language plpgsql
as $$
begin
  insert into public.changes_log (entity, entity_id, op, old_data, new_data)
  values (
    TG_TABLE_NAME,
    coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id'),
    TG_OP,
    case when TG_OP in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when TG_OP in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['tables','guests','menu_items','timeline','tasks','settings','contractors'] loop
    execute format('drop trigger if exists log_change_%1$s on public.%1$I', t);
    execute format(
      'create trigger log_change_%1$s after insert or update or delete on public.%1$I
       for each row execute function public.log_change()', t);
  end loop;
end $$;

-- Доступ как у остальных таблиц
alter table public.contractors enable row level security;
alter table public.changes_log enable row level security;

do $$
declare t text;
begin
  foreach t in array array['contractors','changes_log'] loop
    execute format('drop policy if exists "authenticated full access" on public.%I', t);
    execute format('create policy "authenticated full access" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
