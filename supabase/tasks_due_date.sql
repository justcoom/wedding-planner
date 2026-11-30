-- Дедлайны задач: дата, до которой нужно успеть.
-- Запустить в SQL Editor.

alter table public.tasks add column if not exists due_date date;
