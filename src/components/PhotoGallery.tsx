import { useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { WorkPhoto } from '@/lib/workPhotos';
export default function PhotoGallery({ photos, title }: { photos: WorkPhoto[]; title: string }) {
  const [active, setActive] = useState<number | null>(null);
  const step = (amount: number) => setActive((index) => index === null ? null : (index + amount + photos.length) % photos.length);
  return <section aria-label={`${title} photo gallery`} className="mb-10">
    <div className="mb-5 flex items-center justify-between border-t border-border pt-5"><h2 className="text-sm font-semibold uppercase tracking-widest">The photo story</h2><span className="text-xs text-muted-foreground">{photos.length} photographs</span></div>
    <div className="grid grid-cols-2 items-start gap-4">{photos.map((photo, index) => <figure key={photo.url} className={index === 0 ? 'col-span-2' : ''}><button type="button" aria-label={`View photo ${index + 1}: ${photo.caption || title}`} onClick={() => setActive(index)} className="group relative block w-full overflow-hidden rounded-lg bg-muted"><img loading={index === 0 ? 'eager' : 'lazy'} src={photo.thumbnail_url || photo.url} decoding="async" alt={photo.caption || `${title} — photo ${index + 1}`} className={`w-full object-cover transition-transform duration-500 group-hover:scale-[1.02] ${index === 0 ? 'max-h-[600px]' : 'aspect-[4/3]'}`} /><Maximize2 size={18} className="absolute bottom-3 right-3 text-white drop-shadow" /></button>{photo.caption && <figcaption className="mt-2 text-sm text-muted-foreground">{photo.caption}</figcaption>}</figure>)}</div>
    <Dialog open={active !== null} onOpenChange={(open) => { if (!open) setActive(null); }}><DialogContent className="max-w-5xl" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); }}><DialogTitle className="pr-8">{title}</DialogTitle><DialogDescription>{active !== null ? `${active + 1} of ${photos.length} · ${photos[active]?.caption || 'Photo story'}` : 'Photo story'}</DialogDescription>{active !== null && <img src={photos[active]?.url} alt={photos[active]?.caption || title} className="max-h-[70vh] w-full object-contain" />}<div className="flex justify-between"><Button variant="outline" onClick={() => step(-1)} aria-label="Previous photo"><ChevronLeft />Previous</Button><Button variant="outline" onClick={() => step(1)} aria-label="Next photo">Next<ChevronRight /></Button></div></DialogContent></Dialog>
  </section>;
}
