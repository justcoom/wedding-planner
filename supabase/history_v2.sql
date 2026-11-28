-- История v2: без мусорных записей
-- 1) Undo-восстановление не попадает в журнал, а запись об удалении из журнала убирается
-- 2) Серия быстрых правок одной строки склеивается в одну запись журнала
-- 3) Обновления без фактических изменений не логируются
-- Запустить: SQL Editor → Run

create or replace function public.log_change() returns trigger
language plpgsql
as $$
declare
  recent_id bigint;
  old_j jsonb;
  new_j jsonb;
begin
  -- служебные записи (восстановление после undo) не логируем
  if current_setting('app.skip_log', true) = 'on' then
    return coalesce(new, old);
  end if;

  old_j := case when TG_OP in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  new_j := case when TG_OP in ('INSERT', 'UPDATE') then to_jsonb(new) end;

  if TG_OP = 'UPDATE' then
    old_j := old_j - 'updated_at';
    new_j := new_j - 'updated_at';

    -- обновление без фактических изменений — не логируем
    if old_j = new_j then
      return new;
    end if;

    -- серия быстрых правок одной строки → дополняем последнюю запись журнала,
    -- сохраняя исходное состояние (old_data) для корректного отката всей серии
    select c.id into recent_id
      from public.changes_log c
     where c.entity = TG_TABLE_NAME
       and c.entity_id = to_jsonb(new) ->> 'id'
       and c.op = 'UPDATE'
       and c.created_at > now() - interval '120 seconds'
     order by c.id desc
     limit 1;
    if recent_id is not null then
      update public.changes_log
         set new_data = new_j, created_at = now()
       where id = recent_id;
      return new;
    end if;
  end if;

  insert into public.changes_log (entity, entity_id, op, old_data, new_data)
  values (
    TG_TABLE_NAME,
    coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id'),
    TG_OP,
    case when TG_OP in ('UPDATE', 'DELETE') then old_j end,
    case when TG_OP in ('INSERT', 'UPDATE') then new_j end
  );
  return coalesce(new, old);
end $$;

-- Восстановление строки после undo: без записи в журнал,
-- плюс убираем из журнала саму запись об удалении
create or replace function public.undo_restore(p_entity text, p_row jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  id_type  text;
  set_cols text;
  sel_cols text;
begin
  perform set_config('app.skip_log', 'on', true);

  select data_type into id_type
    from information_schema.columns
   where table_schema = 'public' and table_name = p_entity and column_name = 'id';
  if id_type is null then
    raise exception 'unknown entity: %', p_entity;
  end if;

  select string_agg(quote_ident(column_name), ', ' order by ordinal_position),
         string_agg('s.' || quote_ident(column_name), ', ' order by ordinal_position)
    into set_cols, sel_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = p_entity and column_name <> 'id';

  execute format(
    'update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1) s)
      where t.id = ($2)::%s',
    p_entity, set_cols, sel_cols, p_entity, id_type
  ) using p_row, p_row ->> 'id';

  delete from public.changes_log
   where entity = p_entity
     and entity_id = p_row ->> 'id'
     and op = 'DELETE'
     and id = (select max(id) from public.changes_log
               where entity = p_entity and entity_id = p_row ->> 'id' and op = 'DELETE');
end $$;

revoke execute on function public.undo_restore(text, jsonb) from anon;
grant execute on function public.undo_restore(text, jsonb) to authenticated;
