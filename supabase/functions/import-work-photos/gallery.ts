export const isPixiesetGallery = (value: string) => {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.endsWith('.pixieset.com');
  } catch { return false; }
};
export const isPixiesetImage = (value: string) => {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      (u.hostname.endsWith('.pixieset.com') || u.hostname.endsWith('.pixiesetmedia.com')) &&
      /\.(jpe?g|png|webp)(?:$|\?)/i.test(u.pathname + u.search) && !/logo|favicon|avatar/i.test(u.pathname);
  } catch { return false; }
};
export function extractPhotos(html: string) {
  const decoded = html.replace(/\\\//g, '/').replace(/\\u002[fF]/g, '/').replace(/&amp;/g, '&').replace(/&#x2F;/g, '/');
  const urls = decoded.match(/https:\/\/[^\s"'<>\\]+/g) || [];
  return [...new Set(urls.filter(isPixiesetImage))].slice(0, 100).map((url) => ({ url, caption: '' }));
}
