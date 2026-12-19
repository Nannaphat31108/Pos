import { useStore } from '../store';
import { SheetHead } from './Sheet';
import { useToast } from './Toast';
import { buildIcs } from '../lib/ics';
import { downloadText } from '../lib/download';
import { today } from '../lib/date';

export default function IcsSheet({ onBack }: { onBack?: () => void }) {
  const { list } = useStore();
  const toast = useToast();
  const go = () => {
    const { data, count } = buildIcs(list('events'), list('tasks'), today());
    if (!count) { toast('ยังไม่มีนัดหรืองานที่มีเวลา'); return; }
    downloadText('chiwit-chan.ics', data, 'text/calendar;charset=utf-8');
    toast(`สร้างไฟล์แล้ว ${count} รายการ — เปิดไฟล์เพื่อเพิ่มลงปฏิทิน`);
  };
  return (
    <>
      <SheetHead title="ส่งเข้าปฏิทินมือถือ" onBack={onBack} />
      <p className="heard">สร้างไฟล์ปฏิทิน (.ics) ของนัดทั้งหมด (รวมนัดที่ทำซ้ำ) และงานที่มีเวลา พร้อมเวลาเตือนที่ตั้งไว้ เปิดไฟล์บนมือถือแล้วเพิ่มลงปฏิทิน มือถือจะเตือนให้แม้ปิดแอปนี้ไปแล้ว</p>
      <p className="heard">ถ้าแก้หรือเพิ่มนัดทีหลัง ให้สร้างไฟล์ใหม่อีกครั้ง (บางเครื่องอาจขึ้นรายการซ้ำ ให้ลบอันเก่าในปฏิทิน)</p>
      <div className="acts"><button className="pri" type="button" onClick={go}>สร้างไฟล์ปฏิทิน</button></div>
    </>
  );
}
