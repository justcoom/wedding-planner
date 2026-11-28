-- Пометка «приглашение отправлено»
-- Запустить: SQL Editor → Run

alter table public.guests add column if not exists invite_sent_at timestamptz;
