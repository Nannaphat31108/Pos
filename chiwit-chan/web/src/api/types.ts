// ชนิดข้อมูลตรงกับตารางใน supabase/migrations (ใช้ชื่อคอลัมน์เดียวกัน เพื่อให้ Flutter อ่าน docs/api.md แล้วใช้ตามได้)

export type CatGroup = 'out' | 'in' | 'task' | 'note';

export interface Category {
  id: string;
  user_id: string;
  grp: CatGroup;
  parent_id: string | null;
  name: string;
  sort: number;
  monthly_budget: number | null;
}

export interface Task {
  id: string;
  title: string;
  due_date: string | null;
  due_time: string | null;
  priority: number;
  remind_min: number | null;
  category_id: string | null;
  subcategory_id: string | null;
  place: string;
  note: string;
  done: boolean;
  done_at: string | null;
  created_at: string;
  updated_at: string;
}

export type Repeat = '' | 'daily' | 'weekdays' | 'weekly';

export interface EventItem {
  id: string;
  title: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  repeat: Repeat;
  place: string;
  remind_min: number | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  category_id: string | null;
  subcategory_id: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface Goal {
  id: string;
  title: string;
  current: number;
  target: number;
  unit: string;
  deadline: string | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface Habit {
  id: string;
  title: string;
  note: string;
  created_at: string;
}

export interface HabitLog {
  habit_id: string;
  day: string;
}

export interface Account {
  id: string;
  name: string;
  opening_balance: number;
  balance_as_of: string;
  note: string;
  sort: number;
}

export type TxSource = 'manual' | 'say' | 'slip' | 'chat' | 'recurring' | 'subscription';

export interface Transaction {
  id: string;
  type: 'in' | 'out';
  amount: number;
  date: string;
  category_id: string | null;
  subcategory_id: string | null;
  account_id: string | null;
  note: string;
  source: TxSource;
  recurring_id: string | null;
  subscription_id: string | null;
  period: string | null;
  created_at: string;
  updated_at: string;
}

export interface Settings {
  user_id: string;
  theme_color: string;
  theme_mode: '' | 'light' | 'dark';
  pin_hash: string | null;
  pin_salt: string | null;
  pin_len: number;
}

export interface Profile {
  id: string;
  display_name: string;
}

/** ตารางที่ซิงก์ลงเครื่อง และชนิดแถวของแต่ละตาราง */
export interface Tables {
  categories: Category;
  tasks: Task;
  events: EventItem;
  notes: Note;
  goals: Goal;
  habits: Habit;
  habit_logs: HabitLog;
  accounts: Account;
  transactions: Transaction;
}
export type TableName = keyof Tables;
export const TABLES: TableName[] = ['categories', 'tasks', 'events', 'notes', 'goals', 'habits',
  'habit_logs', 'accounts', 'transactions'];

/** คีย์หลักของแถว (habit_logs ใช้คีย์ผสม) */
export const rowKey = (table: TableName, r: Record<string, unknown>) =>
  table === 'habit_logs' ? `${r.habit_id}|${r.day}` : String(r.id);
