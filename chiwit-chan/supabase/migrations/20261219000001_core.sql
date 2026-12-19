-- =====================================================================
-- ชีวิตฉัน (Chiwit Chan) — เฟส 1: ตารางหลัก + Row Level Security
-- วันที่ทั้งหมดเก็บเป็น date/time ตามเวลาท้องถิ่นไทย (Asia/Bangkok)
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------- ตัวช่วยทั่วไป ----------

-- วันที่ตามเวลาไทยตอนนี้
create or replace function public.th_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Bangkok')::date
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- โปรไฟล์ & ตั้งค่า ----------

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '' check (length(display_name) <= 80),
  created_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  theme_color text not null default '#b8f5d0' check (theme_color ~ '^#[0-9a-fA-F]{6}$'),
  theme_mode text not null default '' check (theme_mode in ('', 'light', 'dark')), -- '' = ตามเครื่อง
  pin_hash text,                -- PBKDF2 ทำฝั่ง client (เฟส 2)
  pin_salt text,
  pin_len smallint not null default 4 check (pin_len between 4 and 6),
  updated_at timestamptz not null default now()
);

-- ---------- หมวดหมู่ (ผู้ใช้แก้เองได้) ----------
-- หมวดใหญ่: parent_id is null, หมวดย่อย: parent_id = หมวดใหญ่
-- รายการอื่นอ้างด้วย id → เปลี่ยนชื่อหมวดแล้วรายการเก่าเปลี่ยนตามทันที

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  grp text not null check (grp in ('out', 'in', 'task', 'note')),
  parent_id uuid references public.categories on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  sort int not null default 0,
  monthly_budget numeric(12,2) check (monthly_budget is null or monthly_budget > 0),
  created_at timestamptz not null default now()
);
create unique index categories_unique_name on public.categories
  (user_id, grp, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(name)));
create index categories_user on public.categories (user_id, grp, sort);

-- ---------- งาน ----------

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (length(trim(title)) between 1 and 300),
  due_date date,
  due_time time,
  priority smallint not null default 1 check (priority between 0 and 2), -- 2 สูง, 1 กลาง, 0 ต่ำ
  remind_min int check (remind_min in (0, 15, 60, 1440)),            -- null = ไม่เตือน
  category_id uuid references public.categories on delete set null,
  subcategory_id uuid references public.categories on delete set null,
  place text not null default '',
  note text not null default '',
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_user_due on public.tasks (user_id, done, due_date);

-- ---------- ตาราง / นัดหมาย ----------

create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (length(trim(title)) between 1 and 300),
  date date not null,
  start_time time,
  end_time time,
  repeat text not null default '' check (repeat in ('', 'daily', 'weekdays', 'weekly')),
  place text not null default '',
  remind_min int check (remind_min in (0, 15, 60, 1440)),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_user_date on public.events (user_id, date);

-- ---------- บันทึก ----------

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null default '',
  body text not null default '',
  category_id uuid references public.categories on delete set null,
  subcategory_id uuid references public.categories on delete set null,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(trim(title)) > 0 or length(trim(body)) > 0)
);
-- ภาษาไทยไม่เว้นวรรคระหว่างคำ → ค้นด้วย trigram (ILIKE) แทน full-text search
create index notes_search on public.notes using gin ((title || ' ' || body) extensions.gin_trgm_ops);
create index notes_tags on public.notes using gin (tags);
create index notes_user on public.notes (user_id, updated_at desc);

-- ---------- เป้าหมาย & นิสัย ----------

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (length(trim(title)) between 1 and 300),
  current numeric not null default 0,
  target numeric not null default 10 check (target > 0),
  unit text not null default 'ครั้ง',
  deadline date,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (length(trim(title)) between 1 and 300),
  note text not null default '',
  created_at timestamptz not null default now()
);

create table public.habit_logs (
  habit_id uuid not null references public.habits on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  primary key (habit_id, day)
);
create index habit_logs_user on public.habit_logs (user_id, day);

-- ---------- การเงิน ----------

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  opening_balance numeric(12,2) not null default 0,
  -- ยอด opening_balance ณ เวลานี้ นับเฉพาะรายการที่บันทึกหลังจากนี้ (ปรับยอดได้โดยตั้งค่าใหม่)
  balance_as_of timestamptz not null default now(),
  note text not null default '',
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  type text not null check (type in ('in', 'out')),
  amount numeric(12,2) not null check (amount > 0),
  date date not null,
  category_id uuid references public.categories on delete set null,
  subcategory_id uuid references public.categories on delete set null,
  account_id uuid references public.accounts on delete set null,
  note text not null default '',
  source text not null default 'manual'
    check (source in ('manual', 'say', 'slip', 'chat', 'recurring', 'subscription')),
  recurring_id uuid,     -- FK เพิ่มในเฟส 2
  subscription_id uuid,  -- FK เพิ่มในเฟส 2
  period text,           -- รอบที่สร้างอัตโนมัติ ('YYYY-MM' / 'YYYY-MM-DD') กันสร้างซ้ำ
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index transactions_user_date on public.transactions (user_id, date);
create index transactions_account on public.transactions (account_id);
create unique index transactions_recurring_once on public.transactions (recurring_id, period)
  where recurring_id is not null;
create unique index transactions_subscription_once on public.transactions (subscription_id, period)
  where subscription_id is not null;

-- ---------- updated_at ----------

create trigger user_settings_touch before update on public.user_settings
  for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();
create trigger events_touch before update on public.events
  for each row execute function public.touch_updated_at();
create trigger notes_touch before update on public.notes
  for each row execute function public.touch_updated_at();
create trigger goals_touch before update on public.goals
  for each row execute function public.touch_updated_at();
create trigger transactions_touch before update on public.transactions
  for each row execute function public.touch_updated_at();

-- ---------- กันการอ้างถึงข้อมูลของคนอื่น ----------
-- RLS ไม่ตรวจ foreign key ให้ จึงต้องเช็กเองว่า category/account/habit เป็นของ user คนเดียวกัน
-- และหมวดย่อยต้องอยู่ใต้หมวดใหญ่ที่เลือก และกลุ่มหมวดต้องตรงกับชนิดรายการ

create or replace function public.check_owner_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(new);
  want_grp text;
  c record;
begin
  want_grp := case tg_table_name
    when 'tasks' then 'task'
    when 'notes' then 'note'
    when 'transactions' then r->>'type'
    else null end;

  if r ? 'category_id' and r->>'category_id' is not null then
    select user_id, grp, parent_id into c from public.categories where id = (r->>'category_id')::uuid;
    if c.user_id is distinct from new.user_id or c.parent_id is not null
       or (want_grp is not null and c.grp <> want_grp) then
      raise exception 'หมวดหมู่ไม่ถูกต้อง' using errcode = '42501';
    end if;
  end if;

  if r ? 'subcategory_id' and r->>'subcategory_id' is not null then
    select user_id, parent_id into c from public.categories where id = (r->>'subcategory_id')::uuid;
    if c.user_id is distinct from new.user_id
       or c.parent_id is distinct from nullif(r->>'category_id', '')::uuid then
      raise exception 'หมวดย่อยไม่ถูกต้อง' using errcode = '42501';
    end if;
  end if;

  if r ? 'account_id' and r->>'account_id' is not null then
    if not exists (select 1 from public.accounts
                   where id = (r->>'account_id')::uuid and user_id = new.user_id) then
      raise exception 'บัญชีไม่ถูกต้อง' using errcode = '42501';
    end if;
  end if;

  if tg_table_name = 'habit_logs' then
    if not exists (select 1 from public.habits
                   where id = (r->>'habit_id')::uuid and user_id = new.user_id) then
      raise exception 'นิสัยไม่ถูกต้อง' using errcode = '42501';
    end if;
  end if;

  if tg_table_name = 'categories' and r->>'parent_id' is not null then
    select user_id, grp, parent_id into c from public.categories where id = (r->>'parent_id')::uuid;
    if c.user_id is distinct from new.user_id or c.grp <> new.grp or c.parent_id is not null then
      raise exception 'หมวดใหญ่ไม่ถูกต้อง' using errcode = '42501';
    end if;
  end if;

  return new;
end $$;

create trigger tasks_refs before insert or update on public.tasks
  for each row execute function public.check_owner_refs();
create trigger notes_refs before insert or update on public.notes
  for each row execute function public.check_owner_refs();
create trigger transactions_refs before insert or update on public.transactions
  for each row execute function public.check_owner_refs();
create trigger habit_logs_refs before insert or update on public.habit_logs
  for each row execute function public.check_owner_refs();
create trigger categories_refs before insert or update on public.categories
  for each row execute function public.check_owner_refs();

-- ---------- Row Level Security: ข้อมูลส่วนตัวเห็นได้เฉพาะเจ้าของ ----------

do $$
declare t text;
begin
  foreach t in array array['user_settings', 'categories', 'tasks', 'events', 'notes', 'goals',
                           'habits', 'habit_logs', 'accounts', 'transactions']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_select on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy own_insert on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy own_update on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy own_delete on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
create policy profiles_self_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- (เฟส 4 เพิ่ม policy ให้เห็นชื่อเพื่อนร่วม workspace)

-- ---------- ยอดคงเหลือบัญชี (security_invoker → ใช้ RLS ของผู้เรียก) ----------

create view public.account_balances with (security_invoker = true) as
select a.id, a.user_id, a.name,
       a.opening_balance
       + coalesce(sum(case t.type when 'in' then t.amount else -t.amount end)
                  filter (where t.created_at > a.balance_as_of), 0) as balance
from public.accounts a
left join public.transactions t on t.account_id = a.id
group by a.id;

-- ---------- ผู้ใช้ใหม่: สร้างโปรไฟล์ ตั้งค่า และหมวดเริ่มต้น ----------

create or replace function public.seed_default_categories(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  defaults jsonb := '{
    "out": [["อาหาร", ["ข้าว", "กาแฟ / เครื่องดื่ม", "ขนม"]],
            ["เดินทาง", ["น้ำมัน", "รถสาธารณะ", "วิน / แท็กซี่"]],
            ["ช้อปปิ้ง", []],
            ["บิล / ค่าน้ำไฟ", ["ค่าไฟ", "ค่าน้ำ", "เน็ต / โทรศัพท์", "ค่าห้อง"]],
            ["การเรียน", []], ["สุขภาพ", []], ["บันเทิง", []], ["ของใช้", []], ["อื่นๆ", []]],
    "in":  [["เงินเดือน / ค่าขนม", []], ["ฟรีแลนซ์", []], ["ขายของ", []], ["ของขวัญ", []], ["อื่นๆ", []]],
    "task": [["เรียน", []], ["งาน", []], ["บ้าน", []], ["ส่วนตัว", []]],
    "note": [["ไอเดีย", []], ["ไดอารี่", []], ["เรียน", []]]
  }';
  g text;
  main jsonb;
  sub jsonb;
  i int;
  j int;
  pid uuid;
begin
  for g in select jsonb_object_keys(defaults) loop
    i := 0;
    for main in select * from jsonb_array_elements(defaults -> g) loop
      insert into public.categories (user_id, grp, name, sort)
        values (uid, g, main ->> 0, i) returning id into pid;
      j := 0;
      for sub in select * from jsonb_array_elements(main -> 1) loop
        insert into public.categories (user_id, grp, parent_id, name, sort)
          values (uid, g, pid, sub #>> '{}', j);
        j := j + 1;
      end loop;
      i := i + 1;
    end loop;
  end loop;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
    values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name',
                             new.raw_user_meta_data ->> 'name',
                             split_part(coalesce(new.email, ''), '@', 1)));
  insert into public.user_settings (user_id) values (new.id);
  perform public.seed_default_categories(new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ฟังก์ชันภายในไม่ต้องให้ client เรียกตรง
revoke execute on function public.seed_default_categories(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.check_owner_refs() from public, anon, authenticated;

-- ---------- Realtime: ซิงก์ข้ามเครื่อง (Realtime เคารพ RLS) ----------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.categories, public.tasks, public.events, public.notes, public.goals,
      public.habits, public.habit_logs, public.accounts, public.transactions, public.user_settings;
  end if;
end $$;
