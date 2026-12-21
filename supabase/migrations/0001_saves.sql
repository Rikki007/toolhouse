-- Сейвы игроков: одна строка на пользователя (Supabase Anonymous Auth -> auth.users)
create table if not exists saves (
  user_id    uuid primary key references auth.users on delete cascade,
  data       jsonb not null,
  saved_at   bigint not null default 0,
  rev        integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Без RLS таблица открыта всем, у кого есть публичный anon-ключ
alter table saves enable row level security;

-- Каждый пользователь видит и меняет только свою строку
create policy "own save select" on saves
  for select using (auth.uid() = user_id);
create policy "own save insert" on saves
  for insert with check (auth.uid() = user_id);
create policy "own save update" on saves
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Ограничение размера сейва (~200 КБ)
alter table saves add constraint saves_size_check
  check (pg_column_size(data) < 200000);

-- RLS фильтрует строки, но не заменяет права на таблицу:
-- роль authenticated должна иметь права на CRUD
grant select, insert, update on table saves to authenticated;
