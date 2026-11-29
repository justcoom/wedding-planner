-- RSVP v2: выбор салата, горячего и напитков на каждого члена семьи.
-- Запустить в SQL Editor после rsvp.sql.
-- get_invitation меняет тип возврата (table → jsonb), поэтому сначала drop.

drop function if exists public.get_invitation(uuid);

-- Анкета целиком: решение семьи + текущий выбор каждого члена
create or replace function public.get_invitation(p_token uuid)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'will_come',   bool_or(rsvp_will_come),
    'note',        max(rsvp_note),
    'answered_at', max(rsvp_answered_at),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name',   name,
        'salad',  salad,
        'main',   main_dish,
        'drinks', rsvp_drinks
      ) order by name)
      from guests
      where rsvp_token = p_token
    ), '[]'::jsonb)
  )
  from guests
  where rsvp_token = p_token;
$$;

-- Отправка анкеты: решение семьи целиком + персональный выбор блюд/напитков.
-- p_members: [{"name":"Иван","salad":"мясной","main":"стейк","drinks":["вино красное"]}, ...]
-- Члены семьи сопоставляются по имени (оно же показано в анкете).
create or replace function public.submit_rsvp_v2(
  p_token uuid,
  p_will_come boolean,
  p_note text,
  p_members jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb;
begin
  update guests
     set rsvp_will_come = p_will_come,
         rsvp_note = coalesce(p_note, ''),
         rsvp_answered_at = now(),
         status = case when p_will_come then 'confirmed' else 'declined' end
   where rsvp_token = p_token;
  if not found then
    raise exception 'invite not found';
  end if;

  for m in select * from jsonb_array_elements(coalesce(p_members, '[]'::jsonb))
  loop
    update guests
       set salad       = coalesce(nullif(m->>'salad', ''), salad),
           main_dish   = coalesce(nullif(m->>'main', ''), main_dish),
           rsvp_drinks = coalesce((
             select array_agg(value::text)
             from jsonb_array_elements_text(m->'drinks')
           ), rsvp_drinks)
     where rsvp_token = p_token
       and name = coalesce(m->>'name', '');
  end loop;
end $$;

revoke all on function public.get_invitation(uuid) from public;
grant execute on function public.get_invitation(uuid) to anon, authenticated;
revoke all on function public.submit_rsvp_v2(uuid, boolean, text, jsonb) from public;
grant execute on function public.submit_rsvp_v2(uuid, boolean, text, jsonb) to anon, authenticated;
