import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

interface SheetApi {
  open: (node: ReactNode) => void;
  close: () => void;
}
const Ctx = createContext<SheetApi>({ open: () => {}, close: () => {} });

export function SheetProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<ReactNode>(null);
  const close = useCallback(() => setNode(null), []);
  const open = useCallback((n: ReactNode) => setNode(n), []);
  useEffect(() => {
    if (!node) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [node, close]);
  return (
    <Ctx.Provider value={{ open, close }}>
      {children}
      {node && (
        <div className="ov on" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div className="sheet" role="dialog" aria-modal="true">{node}</div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export const useSheet = () => useContext(Ctx);

export function SheetHead({ title, onBack }: { title: string; onBack?: () => void }) {
  const { close } = useSheet();
  return (
    <h3>
      {onBack && <button type="button" className="back" onClick={onBack}>‹ กลับ</button>}
      <span style={{ flex: 1, marginLeft: onBack ? 8 : 0 }}>{title}</span>
      <button type="button" onClick={close} aria-label="ปิด">×</button>
    </h3>
  );
}
