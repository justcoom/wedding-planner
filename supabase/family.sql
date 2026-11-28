-- Семьи: одна ссылка-приглашение на всю семью
-- (члены семьи = гости с одинаковым rsvp_token; кнопка «+ член семьи» в планировщике)
-- Запустить: SQL Editor → Run
-- Версия 2: исправлена ошибка "return type mismatch" (drinks возвращался как text)

drop function if exists public.get_invitation(uuid);

create or replace function public.get_invitation(p_token uuid)
returns table (
  guest_names  text[],
  will_come    boolean,
  drinks       text[],
  note         text,
  answered_at  timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    -- все имена семьи одним массивом
    (select array_agg(g.name order by g.name) from public.guests g where g.rsvp_token = p_token),
    -- остальные поля — из последней ответившей строки семьи (значения у всех общие)
    h.rsvp_will_come,
    h.rsvp_drinks,
    h.rsvp_note,
    h.rsvp_answered_at
  from public.guests h
  where h.rsvp_token = p_token
  order by h.rsvp_answered_at desc nulls last
  limit 1;
$$;

revoke all on function public.get_invitation(uuid) from public;
grant execute on function public.get_invitation(uuid) to anon, authenticated;

-- submit_rsvp менять не нужно: он и так обновляет ВСЕХ гостей с этим токеном
