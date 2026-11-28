-- RSVP: токены приглашений + публичные RPC для сайта-приглашения
-- Запустить: SQL Editor → Run

alter table public.guests add column if not exists rsvp_token uuid not null default gen_random_uuid();
alter table public.guests add column if not exists rsvp_will_come boolean;
alter table public.guests add column if not exists rsvp_drinks text[] not null default '{}';
alter table public.guests add column if not exists rsvp_note text not null default '';
alter table public.guests add column if not exists rsvp_answered_at timestamptz;

-- токены тем, у кого ещё нет (массовый бэкфилл)
update public.guests set rsvp_token = gen_random_uuid() where rsvp_token is null;

-- Публичное чтение анкеты по токену (гость не должен видеть чужих данных)
create or replace function public.get_invitation(p_token uuid)
returns table (
  guest_name   text,
  will_come    boolean,
  drinks       text[],
  note         text,
  answered_at  timestamptz
)
language sql
security definer
set search_path = public
as $$
  select name, rsvp_will_come, rsvp_drinks, rsvp_note, rsvp_answered_at
  from guests
  where rsvp_token = p_token;
$$;

-- Публичная отправка анкеты: обновляет гостя и проставляет статус в планировщике
create or replace function public.submit_rsvp(
  p_token uuid,
  p_will_come boolean,
  p_drinks text[],
  p_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update guests
     set rsvp_will_come = p_will_come,
         rsvp_drinks = coalesce(p_drinks, '{}'),
         rsvp_note = coalesce(p_note, ''),
         rsvp_answered_at = now(),
         status = case when p_will_come then 'confirmed' else 'declined' end
   where rsvp_token = p_token;
  if not found then
    raise exception 'invite not found';
  end if;
end $$;

-- Публичная информация о событии: название, дата, тайминг
create or replace function public.get_event_public()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'event_name', s.event_name,
    'event_date', s.event_date,
    'timing', coalesce((
      select jsonb_agg(jsonb_build_object('time', t.time, 'action', t.action) order by t.time)
      from timeline t
    ), '[]'::jsonb)
  )
  from settings s
  where s.id = 1;
$$;

revoke all on function public.get_invitation(uuid) from public;
grant execute on function public.get_invitation(uuid) to anon, authenticated;
revoke all on function public.submit_rsvp(uuid, boolean, text[], text) from public;
grant execute on function public.submit_rsvp(uuid, boolean, text[], text) to anon, authenticated;
revoke all on function public.get_event_public() from public;
grant execute on function public.get_event_public() to anon, authenticated;
