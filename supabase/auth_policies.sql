-- Закрытие базы: доступ только для залогиненных пользователей
-- Выполнить ПОСЛЕ настройки auth в Supabase Dashboard.

do $$
declare t text;
begin
  foreach t in array array['tables','guests','menu_items','timeline','tasks','settings'] loop
    execute format('drop policy if exists "anon full access" on public.%I', t);
    execute format('drop policy if exists "authenticated full access" on public.%I', t);
    execute format('create policy "authenticated full access" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
