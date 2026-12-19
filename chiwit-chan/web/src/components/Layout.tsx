import { NavLink, Outlet } from 'react-router-dom';
import { useStore } from '../store';
import { useSheet } from './Sheet';
import { Picker } from './Forms';
import SettingsSheet from './SettingsSheet';
import Alerts from './Alerts';

const TABS: [string, string, JSX.Element][] = [
  ['/', 'วันนี้', <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>],
  ['/tasks', 'งาน', <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M8 12l3 3 5-6" /></>],
  ['/schedule', 'ตาราง', <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></>],
  ['/notes', 'บันทึก', <><path d="M6 3h9l4 4v14H6z" /><path d="M9 11h7M9 15h7" /></>],
  ['/goals', 'เป้าหมาย', <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>],
  ['/money', 'การเงิน', <><rect x="2" y="6" width="20" height="13" rx="3" /><circle cx="12" cy="12.5" r="2.5" /><path d="M6 10v5M18 10v5" /></>],
];

export default function Layout() {
  const { ready } = useStore();
  const { open } = useSheet();
  const online = typeof navigator === 'undefined' || navigator.onLine;
  return (
    <>
      <header><div className="wrap">
        <div><h1>ชีวิตฉัน</h1><p>{!ready ? 'กำลังโหลด…' : online ? 'ซิงก์ทุกเครื่องแล้ว' : 'ออฟไลน์ — ต่อเน็ตแล้วจะซิงก์ให้'}</p></div>
        <button className="ghost" type="button" onClick={() => open(<SettingsSheet />)}>ตั้งค่า</button>
      </div></header>
      <Alerts />
      <main>{ready ? <Outlet /> : <div className="wrap"><p className="empty" style={{ marginTop: 24 }}>กำลังโหลดข้อมูล…</p></div>}</main>
      <nav className="tabs" aria-label="เมนูหลัก"><div className="wrap">
        {TABS.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>{label}
          </NavLink>
        ))}
      </div></nav>
      <button className="fab" type="button" aria-label="เพิ่มรายการ" onClick={() => open(<Picker />)}>+</button>
    </>
  );
}
