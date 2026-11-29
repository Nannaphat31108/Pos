"""เปิดไฟล์ .xlsx ที่ export ด้วย openpyxl เพื่อยืนยันว่าเป็นไฟล์ Excel จริงและข้อมูลถูกต้อง"""
import sys, os, zipfile
from openpyxl import load_workbook

out = sys.argv[1]
fail = 0
def ok(c, name, extra=''):
    global fail
    print(('  ✔ ' if c else '  ✘ ') + name + ('' if c else f' → {extra}'))
    fail += 0 if c else 1

print('[ตรวจไฟล์ Excel ด้วย openpyxl]')
p = os.path.join(out, 'export_all.xlsx')
ok(zipfile.is_zipfile(p) and zipfile.ZipFile(p).testzip() is None, 'ไฟล์ zip สมบูรณ์')
wb = load_workbook(p)
want = ['บิลขาย', 'รายการสินค้า', 'ภาษีขายรายวัน', 'กะการทำงาน', 'ค่าคอมพนักงาน', 'สต็อกคงเหลือ']
ok(wb.sheetnames == want, 'มี 6 sheet: ' + ', '.join(want), wb.sheetnames)
bills = wb['บิลขาย']
hdr = [c.value for c in bills[1]]
ok(hdr[:3] == ['วันที่', 'เวลา', 'เลขที่บิล'] and bills[1][0].font.b, 'หัวตารางภาษาไทย ตัวหนา', hdr[:3])
rows = list(bills.iter_rows(min_row=2, values_only=True))
ok(len(rows) >= 10, f'บิลขาย {len(rows)} แถว')
total_col = hdr.index('ยอดรวม')
ok(all(isinstance(r[total_col], (int, float)) for r in rows), 'คอลัมน์ยอดรวมเป็นตัวเลข (คำนวณใน Excel ได้)')
ok(any(r[hdr.index('สถานะ')] == 'ยกเลิก' and r[hdr.index('เหตุผลยกเลิก')] for r in rows), 'มีบิลยกเลิกพร้อมเหตุผล')
ok(any(r[hdr.index('เลขใบกำกับเต็มรูป')] for r in rows), 'มีเลขใบกำกับเต็มรูป')
vat = list(wb['ภาษีขายรายวัน'].iter_rows(min_row=2, values_only=True))
paid = [r for r in rows if r[hdr.index('สถานะ')] == 'ปกติ']
ok(len(vat) >= 1 and abs(sum(v[5] for v in vat) - sum(r[total_col] for r in paid)) < 0.01, 'รายงานภาษีขายรายวัน: ยอดรวมตรงกับบิลที่ไม่ยกเลิก', (vat, sum(r[total_col] for r in paid)))
ok(abs(sum(v[3] + v[4] for v in vat) - sum(v[5] for v in vat)) < 0.05, 'มูลค่า + VAT = ยอดรวม')
com = list(wb['ค่าคอมพนักงาน'].iter_rows(min_row=2, values_only=True))
ok(sorted(r[3] for r in com) == [60, 100], 'ค่าคอมพนักงาน 60 และ 100', com)
sh = list(wb['กะการทำงาน'].iter_rows(min_row=2, values_only=True))
ok(len(sh) >= 3 and any(isinstance(r[9], (int, float)) and r[9] < 0 for r in sh) and any(isinstance(r[9], (int, float)) and r[9] > 0 for r in sh), 'sheet กะ มีทั้งเงินขาดและเงินเกิน', sh)
st = list(wb['สต็อกคงเหลือ'].iter_rows(min_row=2, values_only=True))
ok(any(r[0] == 'น้ำดื่ม' for r in st), 'sheet สต็อกมีน้ำดื่ม')
for t, n in [('sales', 3), ('shifts', 1), ('commission', 1), ('stock', 1)]:
    w = load_workbook(os.path.join(out, f'export_{t}.xlsx'))
    ok(len(w.sheetnames) == n, f'export_{t}.xlsx เปิดได้ ({n} sheet)')
sys.exit(1 if fail else 0)
