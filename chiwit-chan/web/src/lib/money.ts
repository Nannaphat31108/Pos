export const baht = (n: number | string | null | undefined) => {
  const v = Number(n || 0);
  return (v < 0 ? '−' : '') + '฿' + Math.abs(v).toLocaleString('th-TH', { maximumFractionDigits: 2 });
};
