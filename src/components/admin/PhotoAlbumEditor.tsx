import { useRef, useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Upload, ImagePlus, Link2, ArrowLeft, ArrowRight, X, Check, Loader2 } from 'lucide-react';
import { WorkPhoto, appendPhotos, PHOTO_LIMIT } from '@/lib/workPhotos';
import { toast } from 'sonner';

type Props = { photos: WorkPhoto[]; onChange: (photos: WorkPhoto[]) => void; onBusy: (busy: boolean) => void; onCover: (url: string) => void; cover?: string };
export default function PhotoAlbumEditor({ photos, onChange, onBusy, onCover, cover }: Props) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [link, setLink] = useState('');
  const [candidates, setCandidates] = useState<WorkPhoto[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const current = useRef(photos); current.current = photos;
  const setWorking = (value: boolean) => { setBusy(value); onBusy(value); };
  const add = (incoming: WorkPhoto[]) => {
    const next = appendPhotos(current.current, incoming); current.current = next; onChange(next);
    if (!cover && next[0]) onCover(next[0].url);
  };
  const invoke = async (body: unknown) => {
    const { data, error } = await supabase.functions.invoke('import-work-photos', { body });
    if (error) {
      if (error instanceof FunctionsHttpError) { const detail = await error.context.json().catch(() => null); throw new Error(detail?.error || error.message); }
      throw error;
    }
    if (data?.error) throw new Error(data.error);
    return data;
  };
  const upload = async (files: File[]) => {
    if (busy) return;
    setError('');
    const valid = files.filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) && f.size <= 15 * 1024 * 1024);
    if (valid.length !== files.length) setError('Some files were skipped. Use JPG, PNG or WebP photos up to 15 MB each.');
    const remaining = PHOTO_LIMIT - current.current.length;
    if (valid.length > remaining) setError(`Albums hold up to ${PHOTO_LIMIT} photos. Only the first ${remaining} new photos will be uploaded.`);
    setWorking(true); let count = 0; const failures: string[] = [];
    try {
      for (const [i, file] of valid.slice(0, remaining).entries()) {
        setProgress(`Uploading photo ${i + 1} of ${Math.min(valid.length, remaining)}`);
        const local = URL.createObjectURL(file);
        add([{ url: local, caption: '' }]);
        try {
          const path = `photos/${crypto.randomUUID()}.${file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'}`;
          const { error: uploadError } = await supabase.storage.from('works-media').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
          if (uploadError) throw uploadError;
          const { data, error: signError } = await supabase.storage.from('works-media').createSignedUrl(path, 157680000);
          if (signError || !data?.signedUrl) { await supabase.storage.from('works-media').remove([path]); throw signError || new Error('Could not prepare photo.'); }
          const next = current.current.map((p) => p.url === local ? { ...p, url: data.signedUrl } : p);
          current.current = next; onChange(next);
          if (!cover && i === 0) onCover(data.signedUrl);
          count++;
        } catch (err: any) {
          const next = current.current.filter((p) => p.url !== local); current.current = next; onChange(next);
          if (!cover && i === 0) onCover(next[0]?.url || '');
          failures.push(`${file.name}: ${err.message}`);
        } finally { URL.revokeObjectURL(local); }
      }
      if (count) toast.success(`${count} photo${count === 1 ? '' : 's'} ready. Review and save your album.`);
      if (failures.length) setError(failures.join('\n'));
    } finally { setWorking(false); setProgress(''); }
  };
  const preview = async () => {
    if (!link.trim() || busy) return;
    setWorking(true); setError(''); setCandidates([]); setProgress('Finding public gallery photos…');
    try {
      const data = await invoke({ action: 'preview', url: link.trim() });
      setCandidates(data.photos); setSelected(new Set(data.photos.map((p: WorkPhoto) => p.url))); setNotice(data.notice || '');
    } catch (err: any) { setError(err.message); }
    finally { setWorking(false); setProgress(''); }
  };
  const importSelected = async () => {
    setWorking(true); setError('');
    const chosen = candidates.filter((p) => selected.has(p.url)).slice(0, PHOTO_LIMIT - current.current.length);
    let count = 0; const failures: string[] = [];
    try {
      for (let i = 0; i < chosen.length; i += 20) {
        setProgress(`Importing ${i + 1}–${Math.min(i + 20, chosen.length)} of ${chosen.length} photos…`);
        const data = await invoke({ action: 'copy', photos: chosen.slice(i, i + 20) });
        add(data.photos); count += data.photos.length;
        failures.push(...(data.failed || []).map((f: { error: string }) => f.error));
      }
      if (count) { toast.success(`${count} photos imported. Save your album to keep them.`); setCandidates([]); }
      if (failures.length) setError(`${failures.length} photos could not be imported. ${failures[0]}`);
    } catch (err: any) { setError(`${err.message} Previously imported photos are retained in this preview.`); }
    finally { setWorking(false); setProgress(''); }
  };
  const move = (index: number, direction: number) => { const next = [...photos]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; onChange(next); };
  return <section className="space-y-4 rounded-xl border border-border bg-muted/20 p-4" aria-label="Photo album editor">
    <div className="flex items-center justify-between"><div><h4 className="font-semibold flex items-center gap-2"><ImagePlus size={18} className="text-accent" /> Photo album</h4><p className="text-xs text-muted-foreground mt-1">Upload, arrange and caption your photographs before publishing.</p></div><span className="text-xs text-muted-foreground">{photos.length}/{PHOTO_LIMIT}</span></div>
    <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(Array.from(e.dataTransfer.files)); }} className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-accent/50 p-7 text-center ${busy ? 'pointer-events-none opacity-50' : 'hover:bg-accent/5'}`}>
      <Upload size={24} className="text-accent" /><span className="text-sm font-medium">Drop photos here or browse your device</span><span className="text-xs text-muted-foreground">Multiple JPG, PNG or WebP · 15 MB per photo</span>
      <input aria-label="Upload album photos" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} className="sr-only" onChange={(e) => { upload(Array.from(e.target.files || [])); e.target.value = ''; }} />
    </label>
    <div><Label htmlFor="photo-gallery-link">Public gallery link</Label><div className="mt-2 flex gap-2"><Input id="photo-gallery-link" value={link} onChange={(e) => { setLink(e.target.value); setCandidates([]); setError(''); }} disabled={busy} placeholder="https://your-studio.pixieset.com/gallery/" /><Button type="button" variant="outline" disabled={busy || !link.trim()} onClick={preview}><Link2 size={14} className="mr-2" /> Preview link</Button></div><p className="mt-2 text-xs text-muted-foreground">Public Pixieset galleries only; password-protected albums cannot be pulled. Google Drive imports need a connection and are currently unavailable.</p></div>
    {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin" />{progress}</p>}
    {error && <p role="alert" className="whitespace-pre-line rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {!!candidates.length && <div className="space-y-3"><div className="flex items-center justify-between"><p className="text-sm font-medium">{candidates.length} photos found · {selected.size} selected</p><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setSelected(selected.size ? new Set() : new Set(candidates.map((p) => p.url)))}>{selected.size ? 'Deselect all' : 'Select all'}</Button></div><p className="text-xs text-muted-foreground">{notice}</p><div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto">{candidates.map((p, i) => <label key={p.url} className="relative cursor-pointer"><img src={p.url} alt={`Gallery preview ${i + 1}`} referrerPolicy="no-referrer" className="h-28 w-full rounded object-cover" /><input type="checkbox" aria-label={`Select gallery photo ${i + 1}`} disabled={busy} checked={selected.has(p.url)} onChange={(e) => setSelected((old) => { const next = new Set(old); e.target.checked ? next.add(p.url) : next.delete(p.url); return next; })} className="absolute left-2 top-2" /></label>)}</div><Button type="button" disabled={busy || !selected.size || photos.length >= PHOTO_LIMIT} onClick={importSelected}>Import selected photos</Button></div>}
    {!!photos.length && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{photos.map((p, i) => <div key={p.url} className="overflow-hidden rounded-lg border border-border bg-background"><div className="relative"><img src={p.url} alt={p.caption || `Album photo ${i + 1}`} className="aspect-[4/3] w-full object-cover" /><Button type="button" size="icon" variant="destructive" disabled={busy} className="absolute right-1 top-1 h-6 w-6" aria-label={`Remove photo ${i + 1}`} onClick={() => { onChange(photos.filter((_, n) => n !== i)); if (cover === p.url) onCover(photos.find((_, n) => n !== i)?.url || ''); }}><X size={12} /></Button></div><div className="space-y-2 p-2"><Input aria-label={`Caption for photo ${i + 1}`} value={p.caption} disabled={busy} placeholder="Add a caption" onChange={(e) => onChange(photos.map((photo, n) => n === i ? { ...photo, caption: e.target.value } : photo))} className="h-8 text-xs" /><div className="flex items-center justify-between"><Button type="button" size="sm" variant={cover === p.url ? 'secondary' : 'ghost'} disabled={busy} className="h-7 px-2 text-xs" onClick={() => onCover(p.url)}>{cover === p.url && <Check size={12} className="mr-1" />}{cover === p.url ? 'Cover' : 'Set cover'}</Button><div className="flex"><Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={busy || i === 0} aria-label={`Move photo ${i + 1} earlier`} onClick={() => move(i, -1)}><ArrowLeft size={12} /></Button><Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={busy || i === photos.length - 1} aria-label={`Move photo ${i + 1} later`} onClick={() => move(i, 1)}><ArrowRight size={12} /></Button></div></div></div></div>)}</div>}
  </section>;
}
