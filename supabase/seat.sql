-- Позиция гостя за столом (0..N-1 по кругу). NULL = не назначено.
alter table guests add column if not exists seat int;
