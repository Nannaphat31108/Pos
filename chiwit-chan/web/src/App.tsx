import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { StoreProvider } from './store';
import { ToastProvider } from './components/Toast';
import { SheetProvider } from './components/Sheet';
import Layout from './components/Layout';
import Login from './pages/Login';
import Privacy from './pages/Privacy';
import Today from './pages/Today';
import Tasks from './pages/Tasks';
import Schedule from './pages/Schedule';
import Notes from './pages/Notes';
import Goals from './pages/Goals';
import Money from './pages/Money';

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <BrowserRouter>
      <ToastProvider>
        <Routes>
          <Route path="/privacy" element={<Privacy />} />
          <Route path="*" element={
            session === undefined ? <div className="wrap"><p className="empty" style={{ marginTop: 24 }}>กำลังโหลด…</p></div>
              : !session ? <Login />
              : (
                <StoreProvider session={session} key={session.user.id}>
                  <SheetProvider>
                    <Routes>
                      <Route element={<Layout />}>
                        <Route index element={<Today />} />
                        <Route path="tasks" element={<Tasks />} />
                        <Route path="schedule" element={<Schedule />} />
                        <Route path="notes" element={<Notes />} />
                        <Route path="goals" element={<Goals />} />
                        <Route path="money" element={<Money />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                      </Route>
                    </Routes>
                  </SheetProvider>
                </StoreProvider>
              )
          } />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}
