-- Привязка Telegram-аккаунта к профилю Supabase Auth:
-- один Telegram-аккаунт <-> один профиль (общий прогресс браузера и Mini App).
create table if not exists telegram_links (
  telegram_id bigint primary key,
  user_id     uuid not null unique references auth.users on delete cascade,
  created_at  timestamptz not null default now()
);

alter table telegram_links enable row level security;

-- Записи создаёт и меняет только Edge Function telegram-auth (service_role).
-- Игроку разрешено только узнать, привязан ли его профиль к Telegram.
revoke all on table telegram_links from anon;
revoke insert, update, delete on table telegram_links from authenticated;
grant select on table telegram_links to authenticated;
grant all on table telegram_links to service_role;

create policy "own telegram link select" on telegram_links
  for select using (auth.uid() = user_id);

-- Одноразовые токены для deep link «Открыть в Telegram» (браузер -> Telegram).
-- Храним только SHA-256-хеш токена; сам токен живёт 10 минут.
create table if not exists telegram_link_tokens (
  token_hash text primary key,
  user_id    uuid not null references auth.users on delete cascade,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists telegram_link_tokens_user_idx on telegram_link_tokens (user_id);

alter table telegram_link_tokens enable row level security;
-- Политик нет: таблица доступна только service_role (Edge Function telegram-auth).
revoke all on table telegram_link_tokens from anon, authenticated;
grant all on table telegram_link_tokens to service_role;

-- Резервные копии сейвов, проигравших при конфликте браузер <-> Telegram.
create table if not exists save_backups (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users on delete cascade,
  data       jsonb not null,
  reason     text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists save_backups_user_idx on save_backups (user_id, created_at desc);

alter table save_backups enable row level security;

revoke all on table save_backups from anon;
revoke update, delete on table save_backups from authenticated;
grant select, insert on table save_backups to authenticated;
grant all on table save_backups to service_role;

create policy "own backup select" on save_backups
  for select using (auth.uid() = user_id);
create policy "own backup insert" on save_backups
  for insert with check (auth.uid() = user_id);

-- Ограничение размера резервной копии (~200 КБ), как у saves.
alter table save_backups add constraint save_backups_size_check
  check (pg_column_size(data) < 200000);
