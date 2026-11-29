-- ขายคล่อง POS (KhaiKlong) schema. {PK} and {TBL} are replaced by the installer for SQLite / MySQL.

CREATE TABLE settings (
  k VARCHAR(64) NOT NULL PRIMARY KEY,
  v TEXT
){TBL};

CREATE TABLE users (
  id {PK},
  name VARCHAR(100) NOT NULL,
  username VARCHAR(50) NOT NULL UNIQUE,
  pin_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'cashier',
  active INT NOT NULL DEFAULT 1,
  created_at DATETIME
){TBL};

CREATE TABLE devices (
  id {PK},
  device_uuid VARCHAR(64) NOT NULL UNIQUE,
  code VARCHAR(10) NOT NULL,
  name VARCHAR(100),
  last_seq INT NOT NULL DEFAULT 0,
  last_seen DATETIME,
  created_at DATETIME
){TBL};

CREATE TABLE tokens (
  token VARCHAR(80) NOT NULL PRIMARY KEY,
  user_id INT NOT NULL,
  device_id INT,
  created_at DATETIME,
  last_used DATETIME
){TBL};

CREATE TABLE categories (
  id {PK},
  name VARCHAR(100) NOT NULL,
  sort INT NOT NULL DEFAULT 0
){TBL};

CREATE TABLE products (
  id {PK},
  category_id INT,
  name VARCHAR(150) NOT NULL,
  kind VARCHAR(10) NOT NULL DEFAULT 'goods',
  price DECIMAL(12,2) NOT NULL DEFAULT 0,
  cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  barcode VARCHAR(64),
  track_stock INT NOT NULL DEFAULT 0,
  stock DECIMAL(12,2) NOT NULL DEFAULT 0,
  low_stock DECIMAL(12,2) NOT NULL DEFAULT 0,
  duration_min INT NOT NULL DEFAULT 0,
  commission_type VARCHAR(10) NOT NULL DEFAULT 'none',
  commission_value DECIMAL(12,2) NOT NULL DEFAULT 0,
  color VARCHAR(10),
  active INT NOT NULL DEFAULT 1,
  updated_at DATETIME
){TBL};
CREATE INDEX idx_products_barcode ON products(barcode);

CREATE TABLE stock_moves (
  id {PK},
  product_id INT NOT NULL,
  qty DECIMAL(12,2) NOT NULL,
  type VARCHAR(10) NOT NULL,
  ref VARCHAR(64),
  note VARCHAR(255),
  user_id INT,
  created_at DATETIME
){TBL};
CREATE INDEX idx_stock_moves_product ON stock_moves(product_id);

CREATE TABLE shifts (
  id {PK},
  user_id INT NOT NULL,
  device_id INT,
  status VARCHAR(10) NOT NULL DEFAULT 'open',
  opened_at DATETIME NOT NULL,
  opening_cash DECIMAL(12,2) NOT NULL DEFAULT 0,
  closed_at DATETIME,
  expected_cash DECIMAL(12,2),
  counted_cash DECIMAL(12,2),
  diff DECIMAL(12,2),
  breakdown TEXT,
  note VARCHAR(255)
){TBL};
CREATE INDEX idx_shifts_user ON shifts(user_id, status);

CREATE TABLE cash_moves (
  id {PK},
  shift_id INT NOT NULL,
  type VARCHAR(5) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  reason VARCHAR(255),
  user_id INT,
  created_at DATETIME
){TBL};

CREATE TABLE sales (
  id {PK},
  uuid VARCHAR(40) NOT NULL UNIQUE,
  doc_no VARCHAR(30) NOT NULL UNIQUE,
  device_id INT,
  shift_id INT,
  user_id INT,
  table_id INT,
  appointment_id INT,
  subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
  discount DECIMAL(12,2) NOT NULL DEFAULT 0,
  vat_mode VARCHAR(10) NOT NULL DEFAULT 'none',
  vat_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  before_vat DECIMAL(12,2) NOT NULL DEFAULT 0,
  vat_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  total DECIMAL(12,2) NOT NULL DEFAULT 0,
  pay_method VARCHAR(12) NOT NULL DEFAULT 'cash',
  cash_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  transfer_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  received DECIMAL(12,2) NOT NULL DEFAULT 0,
  change_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  slip_ref VARCHAR(64),
  slip_verified INT NOT NULL DEFAULT 0,
  status VARCHAR(10) NOT NULL DEFAULT 'paid',
  void_reason VARCHAR(255),
  void_by INT,
  void_approved_by INT,
  voided_at DATETIME,
  tax_invoice_no VARCHAR(30),
  buyer TEXT,
  note VARCHAR(255),
  created_at DATETIME NOT NULL,
  synced_at DATETIME
){TBL};
CREATE INDEX idx_sales_created ON sales(created_at);
CREATE INDEX idx_sales_shift ON sales(shift_id);

CREATE TABLE sale_items (
  id {PK},
  sale_id INT NOT NULL,
  product_id INT,
  name VARCHAR(150) NOT NULL,
  price DECIMAL(12,2) NOT NULL,
  qty DECIMAL(12,2) NOT NULL,
  total DECIMAL(12,2) NOT NULL,
  staff_id INT,
  commission DECIMAL(12,2) NOT NULL DEFAULT 0
){TBL};
CREATE INDEX idx_sale_items_sale ON sale_items(sale_id);

CREATE TABLE slip_checks (
  id {PK},
  trans_ref VARCHAR(64) NOT NULL UNIQUE,
  sale_uuid VARCHAR(40),
  amount DECIMAL(12,2),
  raw TEXT,
  created_at DATETIME
){TBL};

CREATE TABLE dining_tables (
  id {PK},
  name VARCHAR(50) NOT NULL,
  zone VARCHAR(50),
  token VARCHAR(40) NOT NULL UNIQUE,
  sort INT NOT NULL DEFAULT 0,
  active INT NOT NULL DEFAULT 1
){TBL};

CREATE TABLE table_orders (
  id {PK},
  table_id INT NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'open',
  guests INT NOT NULL DEFAULT 0,
  opened_at DATETIME,
  closed_at DATETIME
){TBL};
CREATE INDEX idx_table_orders ON table_orders(table_id, status);

CREATE TABLE table_order_items (
  id {PK},
  order_id INT NOT NULL,
  product_id INT,
  name VARCHAR(150) NOT NULL,
  price DECIMAL(12,2) NOT NULL,
  qty DECIMAL(12,2) NOT NULL,
  note VARCHAR(255),
  source VARCHAR(10) NOT NULL DEFAULT 'staff',
  status VARCHAR(10) NOT NULL DEFAULT 'new',
  sale_id INT,
  created_at DATETIME
){TBL};
CREATE INDEX idx_toi_order ON table_order_items(order_id);

CREATE TABLE appointments (
  id {PK},
  customer_name VARCHAR(100) NOT NULL,
  phone VARCHAR(30),
  product_id INT,
  staff_id INT,
  start_at DATETIME NOT NULL,
  duration_min INT NOT NULL DEFAULT 60,
  status VARCHAR(12) NOT NULL DEFAULT 'booked',
  note VARCHAR(255),
  sale_id INT,
  created_by INT,
  created_at DATETIME
){TBL};
CREATE INDEX idx_appt_start ON appointments(start_at);

CREATE TABLE audit_log (
  id {PK},
  user_id INT,
  action VARCHAR(50) NOT NULL,
  entity VARCHAR(30),
  entity_id VARCHAR(40),
  detail TEXT,
  ip VARCHAR(45),
  created_at DATETIME
){TBL};
CREATE INDEX idx_audit_created ON audit_log(created_at);
