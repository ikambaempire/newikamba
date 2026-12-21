import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Trash2, Plus, Upload, Save, X, Pencil, Eye } from "lucide-react";
import MediaPlayer from "@/components/MediaPlayer";
import { useSearchParams } from "react-router-dom";
import PhotoAlbumEditor from "./PhotoAlbumEditor";
import PhotoGallery from "@/components/PhotoGallery";
import { normalizePhotos, WorkPhoto } from "@/lib/workPhotos";

type Work = {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  content: string | null;
  cover_url: string | null;
  video_url: string | null;
  category: string | null;
  year: string | null;
  client_name: string | null;
  featured: boolean;
  published: boolean;
  show_on_home: boolean;
  orientation: string;
  sort_order: number;
  tags: string[] | null;
  photos: WorkPhoto[];
};

const empty = (): Partial<Work> => ({
  title: "", slug: "", summary: "", content: "",
  cover_url: "", video_url: "", category: "", year: String(new Date().getFullYear()),
  client_name: "", featured: false, published: true, show_on_home: false,
  orientation: "landscape", sort_order: 0, tags: [],
  photos: [],
});

/** Reads intrinsic dimensions of a local file to detect portrait vs landscape. */
const detectOrientation = (file: File): Promise<"portrait" | "landscape"> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const done = (w: number, h: number) => {
      URL.revokeObjectURL(url);
      resolve(h > w ? "portrait" : "landscape");
    };
    if (file.type.startsWith("video")) {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight);
      v.onerror = () => { URL.revokeObjectURL(url); resolve("landscape"); };
      v.src = url;
    } else {
      const img = new Image();
      img.onload = () => done(img.naturalWidth, img.naturalHeight);
      img.onerror = () => { URL.revokeObjectURL(url); resolve("landscape"); };
      img.src = url;
    }
  });

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-");

const WorksManager = () => {
  const { toast } = useToast();
  const [items, setItems] = useState<Work[]>([]);
  const [editing, setEditing] = useState<Partial<Work> | null>(null);
  const [uploading, setUploading] = useState<"cover" | "video" | null>(null);
  const [loading, setLoading] = useState(true);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const load = async () => {
    setLoading(true);
    const { data } = await (supabase as any).from("works").select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    setItems((data as Work[]) || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const editId = searchParams.get("edit");
    if (!editId || items.length === 0) return;
    const selected = items.find((item) => item.id === editId);
    if (selected) setEditing(selected);
  }, [items, searchParams]);

  const closeEditor = () => {
    if (photoBusy || uploading) return;
    setEditing(null);
    if (searchParams.has("edit")) {
      const next = new URLSearchParams(searchParams);
      next.delete("edit");
      setSearchParams(next, { replace: true });
    }
  };

  const handleUpload = async (file: File, kind: "cover" | "video") => {
    setUploading(kind);
    const field = kind === "cover" ? "cover_url" : "video_url";
    // Instant local preview so the editor feels fast; swapped for the hosted URL once upload finishes.
    const localUrl = URL.createObjectURL(file);
    setEditing((e) => e ? { ...e, [field]: localUrl } : e);
    try {
      const orientation = await detectOrientation(file);
      const ext = (file.name.split(".").pop() || "bin").toLowerCase();
      const path = `${kind}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("works-media")
        .upload(path, file, { upsert: false, cacheControl: "31536000", contentType: file.type || undefined });
      if (upErr) throw upErr;
      const { data: signed } = await supabase.storage.from("works-media").createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
      const url = signed?.signedUrl || "";
      if (!url) throw new Error("Could not generate file URL");
      setEditing((e) => e ? { ...e, [field]: url, orientation } : e);
      URL.revokeObjectURL(localUrl);
      toast({ title: "Uploaded", description: `${kind} uploaded successfully.` });
    } catch (err: any) {
      setEditing((e) => e && (e as any)[field] === localUrl ? { ...e, [field]: "" } : e);
      URL.revokeObjectURL(localUrl);
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    if (!editing) return;
    if (uploading || photoBusy) {
      toast({ title: "Upload in progress", description: "Wait for the media upload to finish before saving." });
      return;
    }
    const payload: any = {
      ...editing,
      slug: editing.slug?.trim() || slugify(editing.title || ""),
      photos: normalizePhotos(editing.photos),
    };
    if (payload.category === "Photos" && !payload.photos.length && !payload.cover_url) {
      toast({ title: "Add photographs", description: "Upload or import photos before saving this album.", variant: "destructive" });
      return;
    }
    if (payload.category === "Photos" && !payload.cover_url) payload.cover_url = payload.photos[0]?.url;
    if (!payload.title || !payload.slug) {
      toast({ title: "Missing fields", description: "Title and slug are required.", variant: "destructive" });
      return;
    }
    if ([payload.video_url, payload.cover_url, ...payload.photos.map((p: WorkPhoto) => p.url)].some((url) => typeof url === "string" && url.startsWith("blob:"))) {
      toast({ title: "Media is still uploading", description: "Wait for the upload to finish, then save again.", variant: "destructive" });
      return;
    }
    let res;
    if ((editing as Work).id) {
      const { id, ...rest } = payload;
      res = await (supabase as any).from("works").update(rest).eq("id", id);
    } else {
      res = await (supabase as any).from("works").insert(payload).select("id").single();
    }
    if (res.error) {
      toast({ title: "Save failed", description: res.error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Saved", description: "Work item saved." });
    closeEditor();
    load();
  };

  const togglePublish = async (id: string, published: boolean) => {
    const { error } = await (supabase as any).from("works").update({ published }).eq("id", id);
    if (error) {
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: published ? "Published" : "Unpublished", description: `Work is now ${published ? "visible" : "hidden"} on the site.` });
    load();
  };

  const storagePath = (url?: string | null) => {
    if (!url) return null;
    const m = url.match(/works-media\/(.+?)(\?|$)/);
    return m ? decodeURIComponent(m[1]) : null;
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this work? This cannot be undone.")) return;
    const target = items.find((w) => w.id === id);
    const paths = [...new Set([storagePath(target?.cover_url), storagePath(target?.video_url), ...normalizePhotos(target?.photos).flatMap((p) => [storagePath(p.url), storagePath(p.thumbnail_url)])].filter(Boolean))] as string[];
    const { error } = await (supabase as any).from("works").delete().eq("id", id);
    if (error) { toast({ title: "Delete failed", description: error.message, variant: "destructive" }); return; }
    if (paths.length) await supabase.storage.from("works-media").remove(paths);
    toast({ title: "Deleted" });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold">Our Work · Portfolio Entries</h2>
          <p className="text-sm text-muted-foreground">Add, edit and publish project case studies shown on the public Our Work page.</p>
        </div>
        <div className="flex gap-2"><Button variant="outline" onClick={() => setEditing({ ...empty(), category: "Photos", published: false })} className="gap-2"><Plus size={16} /> New Photo Album</Button><Button onClick={() => setEditing(empty())} className="gap-2">
          <Plus size={16} /> New Work
        </Button></div>
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-muted-foreground">Loading…</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">No works yet. Click "New Work" to add your first.</div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((w) => (
              <li key={w.id} className="flex items-center gap-4 p-4 hover:bg-muted/30">
                <div className="w-20 h-14 rounded bg-muted overflow-hidden shrink-0">
                  {w.cover_url && <img src={w.cover_url} alt={w.title} className="w-full h-full object-cover" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold truncate">{w.title}</p>
                    {!w.published && <span className="text-[10px] uppercase tracking-widest bg-muted text-muted-foreground px-1.5 py-0.5 rounded">Draft</span>}
                    {w.featured && <span className="text-[10px] uppercase tracking-widest bg-accent/15 text-accent px-1.5 py-0.5 rounded">Featured</span>}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">/our-work/{w.slug} · {w.category || "—"} · {w.year || "—"}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Switch
                    checked={w.published}
                    onCheckedChange={(v) => togglePublish(w.id, v)}
                    aria-label={w.published ? "Unpublish" : "Publish"}
                  />
                  <span className="text-[11px] uppercase tracking-widest font-semibold text-muted-foreground w-16 text-right">
                    {w.published ? "Published" : "Draft"}
                  </span>
                </div>
                <Button variant="ghost" size="sm" aria-label={`Edit ${w.title}`} onClick={() => setEditing(w)}><Pencil size={14} /></Button>
                <Button variant="ghost" size="sm" aria-label={`Delete ${w.title}`} onClick={() => remove(w.id)} className="text-destructive"><Trash2 size={14} /></Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-background/70 flex items-center justify-center p-4" onClick={closeEditor}>
          <div role="dialog" aria-modal="true" aria-label={editing.category === "Photos" ? "Photo album editor" : "Work editor"} className="bg-background border border-border rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-background z-10">
              <h3 className="font-bold">{(editing as Work).id ? "Edit work" : "New work"}</h3>
              <Button variant="ghost" size="sm" aria-label="Close editor" disabled={photoBusy || !!uploading} onClick={closeEditor}><X size={16} /></Button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <Label htmlFor="work-title">Title *</Label>
                <Input id="work-title" value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value, slug: editing.slug || slugify(e.target.value) })} />
              </div>
              <div>
                <Label>Slug *</Label>
                <Input value={editing.slug || ""} onChange={(e) => setEditing({ ...editing, slug: slugify(e.target.value) })} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="work-category">Category</Label>
                  <Input id="work-category" list="work-categories" disabled={photoBusy} value={editing.category || ""} onChange={(e) => setEditing({ ...editing, category: e.target.value })} placeholder="Documentary" />
                  <datalist id="work-categories">{["Story", "Event", "Commercial", "Documentary", "Corporate", "Photos"].map((c) => <option key={c} value={c} />)}</datalist>
                </div>
                <div>
                  <Label>Year</Label>
                  <Input value={editing.year || ""} onChange={(e) => setEditing({ ...editing, year: e.target.value })} placeholder="2025" />
                </div>
                <div>
                  <Label>Client</Label>
                  <Input value={editing.client_name || ""} onChange={(e) => setEditing({ ...editing, client_name: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Summary</Label>
                <Textarea rows={2} value={editing.summary || ""} onChange={(e) => setEditing({ ...editing, summary: e.target.value })} />
              </div>
              <div>
                <Label>Full story / content</Label>
                <Textarea rows={8} value={editing.content || ""} onChange={(e) => setEditing({ ...editing, content: e.target.value })} placeholder="Write the full case study. Plain text or paragraphs." />
              </div>

              <div>
                <Label>Tags (comma-separated)</Label>
                <Input
                  value={(editing.tags || []).join(", ")}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean),
                    })
                  }
                  placeholder="documentary, ngo, kigali"
                />
                {!!(editing.tags && editing.tags.length) && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {editing.tags!.map((t) => (
                      <span key={t} className="inline-flex items-center gap-1 bg-accent/15 text-accent text-[11px] uppercase tracking-widest font-semibold px-2 py-1 rounded">
                        {t}
                        <button type="button" onClick={() => setEditing({ ...editing, tags: editing.tags!.filter((x) => x !== t) })} className="hover:opacity-70">
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {editing.category === "Photos" && <PhotoAlbumEditor photos={normalizePhotos(editing.photos)} cover={editing.cover_url || ""} onBusy={setPhotoBusy} onChange={(photos) => setEditing((e) => e ? { ...e, photos } : e)} onCover={(cover_url) => setEditing((e) => e ? { ...e, cover_url } : e)} />}

              {editing.category !== "Photos" && <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Cover image</Label>
                  {editing.cover_url && (
                    <div className="relative mb-2">
                      <img src={editing.cover_url} className="w-full h-28 object-cover rounded" />
                      <Button type="button" variant="destructive" size="sm" onClick={() => setEditing({ ...editing, cover_url: "" })}
                        className="absolute top-1 right-1 h-7 px-2 text-xs">Remove</Button>
                    </div>
                  )}
                  <Input value={editing.cover_url || ""} onChange={(e) => setEditing({ ...editing, cover_url: e.target.value })} placeholder="https://…" className="mb-2" />
                  <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer hover:text-accent">
                    <Upload size={14} />
                    <span>{uploading === "cover" ? "Uploading…" : editing.cover_url ? "Replace image" : "Upload image"}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0], "cover")} />
                  </label>
                </div>
                <div>
                  <Label>Video (optional)</Label>
                  {editing.video_url && (
                    <div className="relative mb-2">
                      <div className="w-full h-28 rounded overflow-hidden bg-black">
                        <MediaPlayer url={editing.video_url} poster={editing.cover_url} className="w-full h-full object-cover" />
                      </div>
                      <Button type="button" variant="destructive" size="sm" onClick={() => setEditing({ ...editing, video_url: "" })}
                        className="absolute top-1 right-1 h-7 px-2 text-xs">Remove</Button>
                    </div>
                  )}
                  <Input value={editing.video_url || ""} onChange={(e) => setEditing({ ...editing, video_url: e.target.value })} placeholder="https://…/video.mp4" className="mb-2" />
                  <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer hover:text-accent">
                    <Upload size={14} />
                    <span>{uploading === "video" ? "Uploading…" : editing.video_url ? "Replace video" : "Upload video"}</span>
                    <input type="file" accept="video/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0], "video")} />
                  </label>
                </div>
              </div>}

              {editing.category === "Photos" && !!normalizePhotos(editing.photos).length && <PhotoGallery photos={normalizePhotos(editing.photos)} title={editing.title || "Album preview"} />}
              {editing.category !== "Photos" && (editing.video_url || editing.cover_url) && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Eye size={14} className="text-accent" />
                    <Label className="text-xs uppercase tracking-widest font-bold">Preview (as it will appear on the site)</Label>
                  </div>
                  <div className={`rounded-xl overflow-hidden bg-black mx-auto ${editing.orientation === "portrait" ? "aspect-[9/16] max-w-[260px]" : "aspect-video"}`}>
                    <MediaPlayer url={editing.video_url} poster={editing.cover_url} title={editing.title} controls className="w-full h-full object-cover" />
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-2">Review this before turning on "Published". Instagram/YouTube/Vimeo/TikTok links auto-play and loop with no profile chrome.</p>
                </div>
              )}

              <div>
                <Label>Orientation</Label>
                <div className="flex gap-2 mt-1">
                  {(["landscape", "portrait"] as const).map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => setEditing({ ...editing, orientation: o })}
                      className={`px-3 py-1.5 rounded-md text-xs uppercase tracking-widest font-semibold border transition-colors ${
                        (editing.orientation || "landscape") === o
                          ? "bg-accent text-accent-foreground border-accent"
                          : "border-border text-muted-foreground hover:border-accent"
                      }`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">Detected automatically on upload. Portrait keeps vertical videos uncropped.</p>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-2">
                <div className="flex items-center gap-2">
                  <Switch checked={!!editing.published} onCheckedChange={(v) => setEditing({ ...editing, published: v })} />
                  <Label>Published</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={!!editing.featured} onCheckedChange={(v) => setEditing({ ...editing, featured: v })} />
                  <Label>Featured</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={!!editing.show_on_home} onCheckedChange={(v) => setEditing({ ...editing, show_on_home: v })} />
                  <Label>Show on homepage</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Label>Sort</Label>
                  <Input type="number" className="w-20" value={editing.sort_order ?? 0} onChange={(e) => setEditing({ ...editing, sort_order: parseInt(e.target.value) || 0 })} />
                </div>
              </div>
            </div>
            <div className="p-5 border-t border-border flex justify-end gap-2 sticky bottom-0 bg-background">
              <Button variant="outline" disabled={photoBusy || !!uploading} onClick={closeEditor}>Cancel</Button>
              <Button onClick={save} disabled={uploading !== null || photoBusy} className="gap-2"><Save size={14} /> {uploading || photoBusy ? "Preparing media…" : "Save"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WorksManager;
