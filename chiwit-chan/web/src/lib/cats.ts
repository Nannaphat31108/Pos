import type { Category, CatGroup } from '../api/types';

export const GROUP_NAME: Record<CatGroup, string> = { out: 'รายจ่าย', in: 'รายรับ', task: 'งาน', note: 'บันทึก' };

const bySort = (a: Category, b: Category) => a.sort - b.sort || a.name.localeCompare(b.name, 'th');

export const mainCats = (all: Category[], grp: CatGroup) =>
  all.filter((c) => c.grp === grp && !c.parent_id).sort(bySort);

export const subCats = (all: Category[], parentId: string | null | undefined) =>
  parentId ? all.filter((c) => c.parent_id === parentId).sort(bySort) : [];

/** 'อาหาร › ข้าว' */
export function catLabel(byId: Record<string, Category>, catId?: string | null, subId?: string | null) {
  return [catId && byId[catId]?.name, subId && byId[subId]?.name].filter(Boolean).join(' › ');
}

/** หมวด "อื่นๆ" หรือหมวดแรก ใช้เป็นค่าเริ่มต้นของรายรับรายจ่าย */
export const defaultCat = (all: Category[], grp: CatGroup) => {
  const l = mainCats(all, grp);
  return grp === 'out' || grp === 'in' ? l[0]?.id ?? null : null;
};
