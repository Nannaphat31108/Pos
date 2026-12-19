import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase, supabaseConfigured } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [err, setErr] = useState('');
  const redirectTo = window.location.origin + '/';

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErr('กรุณาใส่อีเมลให้ถูกต้อง'); setState('error'); return; }
    setState('sending');
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo } });
    if (error) { setErr(error.message); setState('error'); } else setState('sent');
  };
  const google = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) { setErr(error.message); setState('error'); }
  };

  return (
    <div className="login">
      <section className="hero"><div className="wrap">
        <p className="day">แอปจัดการชีวิตประจำวัน</p>
        <h2>ชีวิตฉัน</h2>
        <p>งาน ตาราง บันทึก เป้าหมาย และการเงิน ครบในที่เดียว</p>
      </div></section>
      <div className="wrap">
        {!supabaseConfigured && (
          <p className="empty over">ยังไม่ได้ตั้งค่า Supabase — ใส่ VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY ในไฟล์ .env (ดู README)</p>
        )}
        {state === 'sent' ? (
          <div className="fc ok" style={{ marginTop: 24 }}>
            <b>ส่งลิงก์เข้าสู่ระบบแล้ว ✉️</b>
            <span>เปิดอีเมล {email} แล้วกดลิงก์ในอีเมลบนเครื่องนี้ (ถ้าไม่เห็น ลองดูในโฟลเดอร์สแปม)</span>
          </div>
        ) : (
          <>
            <h2>เข้าสู่ระบบ</h2>
            <form onSubmit={sendLink}>
              <label className="fld"><span>อีเมล</span>
                <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </label>
              <div className="acts"><button className="pri" type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'กำลังส่ง…' : 'ส่งลิงก์เข้าสู่ระบบทางอีเมล'}</button></div>
            </form>
            <div className="or"><span>หรือ</span></div>
            <button className="gbtn" type="button" onClick={google}>เข้าสู่ระบบด้วย Google</button>
          </>
        )}
        {state === 'error' && <p className="over" role="alert">{err}</p>}
        <p className="heard" style={{ marginTop: 24 }}>
          เมื่อเข้าสู่ระบบ ถือว่าคุณรับทราบ <Link to="/privacy">นโยบายความเป็นส่วนตัว</Link> ข้อมูลของคุณ (เงิน บันทึก ตาราง) เห็นได้เฉพาะคุณเท่านั้น และลบบัญชีพร้อมข้อมูลทั้งหมดได้ทุกเมื่อ
        </p>
      </div>
    </div>
  );
}
