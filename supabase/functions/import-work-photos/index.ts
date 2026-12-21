import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { extractPhotos, isPixiesetGallery, isPixiesetImage } from './gallery.ts';
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('preview'), url: z.string().url().max(2048) }),
  z.object({ action: z.literal('copy'), photos: z.array(z.object({ url: z.string().url().max(4096), caption: z.string().max(500) })).min(1).max(20) }),
]);
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
async function safeFetch(url: string, image = false): Promise<Response> {
  for (let i = 0; i < 4; i++) {
    if (!(image ? isPixiesetImage(url) : isPixiesetGallery(url))) throw new Error('Only public Pixieset galleries and their images are supported.');
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = new URL(res.headers.get('location')!, url).href; await res.body?.cancel(); continue; }
    if (!res.ok) { await res.body?.cancel(); throw new Error(res.status === 403 ? 'Pixieset refused this automated request (403). A public gallery can still block automated retrieval. Connect Firecrawl to try rendered gallery retrieval; this does not bypass passwords or private galleries.' : `Pixieset returned ${res.status}. Check the gallery link and its access settings.`); }
    return res;
  }
  throw new Error('Too many gallery redirects.');
}
async function boundedBody(res: Response, limit: number) {
  if (Number(res.headers.get('content-length')) > limit) { await res.body?.cancel(); throw new Error('The file is too large. Maximum photo size is 15 MB.'); }
  const reader = res.body!.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > limit) { await reader.cancel(); throw new Error('The file exceeds the import size limit.'); } chunks.push(value); }
  const result = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; } return result;
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Sign in to import photos.' }, 401);
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return reply({ error: 'Sign in to import photos.' }, 401);
    const roles = await Promise.all(['super_admin', 'org_admin'].map((role) => client.rpc('has_role', { _user_id: user.id, _role: role })));
    if (!roles.some((r) => r.data === true)) return reply({ error: 'Only portfolio administrators can import photos.' }, 403);
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return reply({ error: 'Invalid gallery request.', details: parsed.error.flatten() }, 400);
    const body = parsed.data;
    if (body.action === 'preview') {
      if (new URL(body.url).hostname === 'drive.google.com') return reply({ error: 'Google Drive is not linked to this project. The connection owner must give the project owner Can use access in Sharing, then link the connection to enable imports.' }, 409);
      if (!isPixiesetGallery(body.url)) return reply({ error: 'Use a public gallery link ending in .pixieset.com. Custom-domain galleries are not supported yet.' }, 400);
      const res = await safeFetch(body.url);
      const html = new TextDecoder().decode(await boundedBody(res, 5 * 1024 * 1024));
      const photos = extractPhotos(html);
      if (!photos.length) return reply({ error: 'No accessible photos were found. The gallery may require a password or load images privately. Try local upload instead.' }, 422);
      return reply({ photos, notice: 'Showing up to 100 accessible images. Review before importing; this may not include every gallery set.' });
    }
    if (body.photos.some((p) => !isPixiesetImage(p.url))) return reply({ error: 'Only Pixieset image URLs can be imported.' }, 400);
    const photos = []; const failed = [];
    for (const photo of body.photos) {
      try {
        const res = await safeFetch(photo.url, true); const type = res.headers.get('content-type')?.split(';')[0] || '';
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) { await res.body?.cancel(); throw new Error('Unsupported image format.'); }
        const bytes = await boundedBody(res, 15 * 1024 * 1024);
        const path = `photos/${user.id}/${crypto.randomUUID()}.${type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'}`;
        const { error: uploadError } = await client.storage.from('works-media').upload(path, bytes, { contentType: type, cacheControl: '31536000' });
        if (uploadError) throw uploadError;
        const { data, error: signError } = await client.storage.from('works-media').createSignedUrl(path, 157680000);
        if (signError || !data?.signedUrl) { await client.storage.from('works-media').remove([path]); throw signError || new Error('Could not create photo URL.'); }
        photos.push({ url: data.signedUrl, caption: photo.caption });
      } catch (err) { failed.push({ url: photo.url, error: err instanceof Error ? err.message : 'Photo import failed.' }); }
    }
    return reply({ photos, failed });
  } catch (err) { return reply({ error: err instanceof Error ? err.message : 'Photo import failed.' }, 400); }
});
