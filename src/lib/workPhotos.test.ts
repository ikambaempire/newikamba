import { describe, expect, it } from 'vitest';
import { appendPhotos, isPortfolioWork, normalizePhotos } from './workPhotos';
import { extractPhotos, isPixiesetGallery, isPixiesetImage } from '../../supabase/functions/import-work-photos/gallery';
describe('photo portfolio', () => {
  it('includes Photos albums without videos and excludes old image-only samples', () => {
    expect(isPortfolioWork({ category: 'Photos', photos: [{ url: 'https://example.com/photo.jpg', caption: '' }] })).toBe(true);
    expect(isPortfolioWork({ category: 'Story', cover: 'https://example.com/sample.jpg' })).toBe(false);
    expect(isPortfolioWork({ category: 'Story', video: 'https://youtu.be/film' })).toBe(true);
  });
  it('preserves captions and order and avoids duplicate photos', () => {
    const photos = normalizePhotos([{ url: 'https://example.com/1.jpg', caption: 'A moment' }, { url: 'javascript:alert(1)' }]);
    expect(appendPhotos(photos, [...photos, { url: 'https://example.com/2.jpg', caption: 'Another moment' }])).toEqual([
      { url: 'https://example.com/1.jpg', caption: 'A moment' }, { url: 'https://example.com/2.jpg', caption: 'Another moment' },
    ]);
  });
  it('keeps small thumbnails for fast cards without losing full-size photos', () => {
    expect(normalizePhotos([{ url: 'https://example.com/full.webp', thumbnail_url: 'https://example.com/thumb.webp', caption: 'A moment' }])).toEqual([{ url: 'https://example.com/full.webp', thumbnail_url: 'https://example.com/thumb.webp', caption: 'A moment' }]);
  });
  it('extracts and deduplicates only Pixieset photos, not logos or unrelated hosts', () => {
    const url = 'https://images.pixieset.com/123/photo.jpg';
    expect(extractPhotos(`<img src="${url}"><script>"${url.replace(/\//g, '\\/')}"</script><img src="https://images.pixieset.com/logo.jpg"><img src="https://evil.example/photo.jpg">`)).toEqual([{ url, caption: '' }]);
  });
  it('rejects unsafe gallery and image destinations', () => {
    expect(isPixiesetGallery('https://studio.pixieset.com/gallery/')).toBe(true);
    for (const url of ['http://studio.pixieset.com/', 'https://pixieset.com.evil.test/', 'https://user:pass@studio.pixieset.com/', 'https://studio.pixieset.com:8080/', 'https://127.0.0.1/']) expect(isPixiesetGallery(url)).toBe(false);
    expect(isPixiesetImage('https://images.pixieset.com/a/photo.webp')).toBe(true);
    expect(isPixiesetImage('https://images.pixieset.com/script.js')).toBe(false);
  });
});
