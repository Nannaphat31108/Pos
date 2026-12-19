import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type ToastFn = (msg: string, undo?: () => void) => void;
const Ctx = createContext<ToastFn>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; undo?: () => void } | null>(null);
  const timer = useRef<number>(undefined);
  const toast = useCallback<ToastFn>((text, undo) => {
    setMsg({ text, undo });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 5000);
  }, []);
  return (
    <Ctx.Provider value={toast}>
      {children}
      <div className={`toast ${msg ? 'on' : ''}`} role="status" aria-live="polite">
        <span>{msg?.text}</span>
        {msg?.undo && (
          <button type="button" onClick={() => { msg.undo?.(); setMsg(null); }}>เลิกทำ</button>
        )}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
