import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { useSheet, SheetHead } from './Sheet';
import { useToast } from './Toast';
import IcsSheet from './IcsSheet';
import { supabase } from '../lib/supabase';
import { downloadText } from '../lib/download';
import { today } from '../lib/date';
import { TABLES } from '../api/types';

export default function SettingsSheet() {
  const { open } = useSheet();
  const { profile, session } = useStore();
  const back = () => open(<SettingsSheet />);
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  return (
    <>
      <SheetHead title="ตั้งค่า" />
      <div className="menu">
        <button type="button" onClick={() => open(<ProfileSheet onBack={back} />)}>
          <span>ชื่อที่แสดง<small>{profile?.display_name || session.user.email}</small></span>›</button>
        <button type="button" onClick={() => open(<IcsSheet onBack={back} />)}>
          <span>ส่งเข้าปฏิทินมือถือ<small>ให้มือถือเตือนแม้ปิดแอป</small></span>›</button>
        <button type="button" onClick={() => open(<NotifSheet onBack={back} />)}>
          <span>การแจ้งเตือน<small>{perm === 'granted' ? 'เปิดอยู่ (ขณะเปิดแอป)' : 'แจ้งเตือนในแอป'}</small></span>›</button>
        <button type="button" onClick={() => open(<DataSheet onBack={back} />)}>
          <span>ข้อมูลและความเป็นส่วนตัว<small>ดาวน์โหลดข้อมูล · ลบบัญชี</small></span>›</button>
        <button type="button" onClick={() => void supabase.auth.signOut()}>
          <span>ออกจากระบบ<small>{session.user.email}</small></span>›</button>
      </div>
    </>
  );
}

function ProfileSheet({ onBack }: { onBack: () => void }) {
  const { profile, saveProfile } = useStore();
  const toast = useToast();
  const [name, setName] = useState(profile?.display_name || '');
  return (
    <>
      <SheetHead title="ชื่อที่แสดง" onBack={onBack} />
      <form onSubmit={(e) => { e.preventDefault(); void saveProfile({ display_name: name.trim().slice(0, 80) }); toast('บันทึกชื่อแล้ว'); onBack(); }}>
        <label className="fld"><span>ชื่อที่เพื่อนร่วมทีมจะเห็น</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
        <div className="acts"><button className="pri" type="submit">บันทึก</button></div>
      </form>
    </>
  );
}

function NotifSheet({ onBack }: { onBack: () => void }) {
  const toast = useToast();
  const supported = 'Notification' in window;
  const ask = async () => {
    try {
      const r = await Notification.requestPermission();
      toast(r === 'granted' ? 'เปิดแจ้งเตือนเบราว์เซอร์แล้ว' : 'เบราว์เซอร์ไม่อนุญาต — ยังเด้งเตือนในแอปได้');
    } catch { toast('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน'); }
  };
  return (
    <>
      <SheetHead title="การแจ้งเตือน" onBack={onBack} />
      <div className="set">
        <p>ตอนนี้แอปเด้งเตือนเมื่อถึงเวลางานหรือนัดที่ตั้งเตือนไว้ ขณะที่เปิดแอปอยู่ ถ้าอยากให้เตือนตอนปิดแอป ใช้ “ส่งเข้าปฏิทินมือถือ” ไปก่อน (การแจ้งเตือนแบบ push ที่ใช้ได้แม้ปิดแอปจะมาในอัปเดตถัดไป)</p>
        <div className="qa">
          {supported && Notification.permission === 'default' && <button className="chip" type="button" onClick={ask}>ขอสิทธิ์แจ้งเตือนเบราว์เซอร์</button>}
          <button className="chip" type="button" onClick={() => window.dispatchEvent(new CustomEvent('chiwit:alert', { detail: { title: 'ทดสอบแจ้งเตือน', sub: 'ถ้าได้ยินเสียง แปลว่าพร้อมใช้งาน' } }))}>ทดสอบเสียงเตือน</button>
        </div>
      </div>
    </>
  );
}

function DataSheet({ onBack }: { onBack: () => void }) {
  const { rows, settings, profile, session } = useStore();
  const { open, close } = useSheet();
  const exportData = () => {
    const out: Record<string, unknown> = {
      exported_at: new Date().toISOString(),
      account: { email: session.user.email, profile, settings: settings && { ...settings, pin_hash: undefined, pin_salt: undefined } },
    };
    for (const t of TABLES) out[t] = Object.values(rows[t]);
    downloadText(`chiwit-chan-${today()}.json`, JSON.stringify(out, null, 2), 'application/json');
  };
  return (
    <>
      <SheetHead title="ข้อมูลและความเป็นส่วนตัว" onBack={onBack} />
      <div className="menu">
        <button type="button" onClick={exportData}><span>ดาวน์โหลดข้อมูลของฉัน<small>ไฟล์ JSON ของข้อมูลทั้งหมด</small></span>↓</button>
        <Link to="/privacy" className="menuLink" onClick={close}><span>นโยบายความเป็นส่วนตัว<small>PDPA</small></span>›</Link>
        <button type="button" className="danger" onClick={() => open(<DeleteSheet onBack={() => open(<DataSheet onBack={onBack} />)} />)}>
          <span>ลบบัญชีและข้อมูลทั้งหมด<small>ลบถาวร กู้คืนไม่ได้</small></span>›</button>
      </div>
    </>
  );
}

const CONFIRM = 'ลบบัญชี';

function DeleteSheet({ onBack }: { onBack: () => void }) {
  const [txt, setTxt] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const del = async () => {
    setBusy(true); setErr('');
    const { error } = await supabase.functions.invoke('delete-account', { body: { confirm: CONFIRM } });
    if (error) { setErr('ลบบัญชีไม่สำเร็จ ลองใหม่อีกครั้ง'); setBusy(false); return; }
    localStorage.clear();
    sessionStorage.clear();
    await supabase.auth.signOut({ scope: 'local' });
    window.location.replace('/?deleted=1');
  };
  return (
    <>
      <SheetHead title="ลบบัญชีและข้อมูลทั้งหมด" onBack={onBack} />
      <p className="heard">ระบบจะลบบัญชีของคุณ พร้อมงาน ตาราง บันทึก เป้าหมาย นิสัย ข้อมูลการเงิน และหมวดหมู่ทั้งหมดอย่างถาวร กู้คืนไม่ได้ แนะนำให้ดาวน์โหลดข้อมูลเก็บไว้ก่อน</p>
      <label className="fld"><span>พิมพ์คำว่า “{CONFIRM}” เพื่อยืนยัน</span><input value={txt} onChange={(e) => setTxt(e.target.value)} autoComplete="off" /></label>
      {err && <p className="over" role="alert">{err}</p>}
      <div className="acts"><button className="pri dangerBtn" type="button" disabled={txt.trim() !== CONFIRM || busy} onClick={del}>{busy ? 'กำลังลบ…' : 'ลบถาวร'}</button></div>
    </>
  );
}
