-- ทดสอบ RLS เฟส 1: รันหลัง migration (ดู README หัวข้อ "ทดสอบฐานข้อมูล")
-- ผู้ใช้ A และ B ต้องมองไม่เห็น/แก้ไม่ได้ข้อมูลของกันและกัน
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.com'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.com');

do $$ begin
  assert (select count(*) from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 31,
    'ต้องมีหมวดเริ่มต้น 31 หมวด';
  assert (select count(*) from public.profiles) = 2;
  assert (select count(*) from public.user_settings) = 2;
end $$;

set role authenticated;

-- ===== ผู้ใช้ A =====
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.tasks (title, due_date) values ('งานของ A', '2026-12-20');
insert into public.accounts (name, opening_balance) values ('กสิกร', 1000);
insert into public.transactions (type, amount, date, category_id, account_id)
  select 'out', 120, '2026-12-19', c.id, a.id
  from public.categories c, public.accounts a where c.grp = 'out' and c.name = 'อาหาร' limit 1;
insert into public.habits (title) values ('ดื่มน้ำ');
insert into public.habit_logs (habit_id, day) select id, '2026-12-19' from public.habits;
do $$ begin
  assert (select balance from public.account_balances) = 880, 'ยอดบัญชีต้องเป็น 880';
end $$;

-- หมวดผิดกลุ่ม (ใช้หมวดงานกับรายจ่าย) ต้องล้ม
do $$ begin
  begin
    insert into public.transactions (type, amount, date, category_id)
      select 'out', 1, '2026-12-19', id from public.categories where grp = 'task' limit 1;
    raise exception 'ควรล้ม: หมวดผิดกลุ่ม';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ===== ผู้ใช้ B =====
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from public.tasks) = 0, 'B ต้องไม่เห็นงานของ A';
  assert (select count(*) from public.transactions) = 0, 'B ต้องไม่เห็นเงินของ A';
  assert (select count(*) from public.account_balances) = 0, 'B ต้องไม่เห็นบัญชีของ A';
  assert (select count(*) from public.categories) = 31, 'B เห็นเฉพาะหมวดตัวเอง';
  assert (select count(*) from public.profiles) = 1;
end $$;

-- B แก้/ลบของ A ไม่ได้ (ไม่มีแถวถูกแตะ)
update public.tasks set title = 'hacked';
delete from public.transactions;

-- B ใส่ user_id ของ A ไม่ได้
do $$ begin
  begin
    insert into public.notes (user_id, title) values ('aaaaaaaa-0000-0000-0000-000000000001', 'x');
    raise exception 'ควรล้ม: ใส่ user_id คนอื่น';
  exception when insufficient_privilege then null;
  end;
end $$;

-- B อ้างหมวด/บัญชีของ A ไม่ได้ (รู้ id ก็ไม่ได้)
do $$ declare cid uuid; aid uuid; begin
  set local role postgres;
  select id into cid from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and grp = 'out' and parent_id is null limit 1;
  select id into aid from public.accounts limit 1;
  set local role authenticated;
  begin
    insert into public.transactions (type, amount, date, category_id) values ('out', 5, '2026-12-19', cid);
    raise exception 'ควรล้ม: หมวดของคนอื่น';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.transactions (type, amount, date, account_id) values ('out', 5, '2026-12-19', aid);
    raise exception 'ควรล้ม: บัญชีของคนอื่น';
  exception when insufficient_privilege then null;
  end;
end $$;

-- anon มองไม่เห็นอะไรเลย
set role anon;
do $$ begin
  assert (select count(*) from public.categories) = 0;
end $$;

reset role;
do $$ begin
  assert (select title from public.tasks) = 'งานของ A', 'งานของ A ต้องไม่ถูกแก้';
  assert (select count(*) from public.transactions) = 1, 'เงินของ A ต้องไม่ถูกลบ';
end $$;

-- ลบบัญชีผู้ใช้ → ข้อมูลทั้งหมดหายตาม (PDPA)
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from public.tasks) = 0;
  assert (select count(*) from public.transactions) = 0;
  assert (select count(*) from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 0;
  assert (select count(*) from public.habit_logs) = 0;
end $$;

\echo 'RLS core: ผ่านทั้งหมด'
