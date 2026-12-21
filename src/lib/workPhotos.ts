export type WorkPhoto = { url: string; caption: string; thumbnail_url?: string };
export const PHOTO_LIMIT = 100;
export function normalizePhotos(value: unknown): WorkPhoto[] {
  if (!Array.isArray(value)) return [];
  return value.filter((p) => p && typeof p.url === 'string' && /^(https?:|blob:)/.test(p.url))
    .map((p) => ({ url: p.url, caption: typeof p.caption === 'string' ? p.caption : '', ...(typeof p.thumbnail_url === 'string' && /^https?:/.test(p.thumbnail_url) ? { thumbnail_url: p.thumbnail_url } : {}) }));
}
export function appendPhotos(existing: WorkPhoto[], incoming: WorkPhoto[]) {
  const seen = new Set(existing.map((p) => p.url));
  return [...existing, ...incoming.filter((p) => { if (seen.has(p.url)) return false; seen.add(p.url); return true; })].slice(0, PHOTO_LIMIT);
}
export function isPortfolioWork(work: { category: string; video?: string; photos?: WorkPhoto[]; cover?: string }) {
  return Boolean(work.video || (work.category === 'Photos' && (work.photos?.length || work.cover)));
}
