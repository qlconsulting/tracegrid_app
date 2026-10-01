import 'server-only';
import { publicSourceUrl, resolvePublicSource, pageTransport } from '../source-retrieval/url';
import { RuntimeFailure } from '../runtime/contracts';
const MAX_REMOTE_BYTES = 32 * 1024 * 1024;
export async function loadGridMedia(value: string) {
  let url = publicSourceUrl(value);
  for (let hop = 0; hop < 4; hop++) {
    await resolvePublicSource(url);
    const transport = pageTransport(url);
    try {
      const response = await transport.fetch(url.href, { method: 'GET', signal: AbortSignal.timeout(20000), redirect: 'manual', headers: { Accept: 'image/jpeg,image/png,image/webp,audio/*,video/*' } });
      if ([301, 302, 303, 307, 308].includes(response.status)) { await response.body?.cancel(); const location = response.headers.get('location'); if (!location) break; url = publicSourceUrl(new URL(location, url).href); continue; }
      const mime = response.headers.get('content-type')?.split(';')[0].toLowerCase() || '';
      if (!response.ok || !/^(image\/(jpeg|png|webp|gif)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+)$/.test(mime)) { await response.body?.cancel(); throw new RuntimeFailure('invalid_arguments', 'Use a direct image, audio or video link. You can also upload the original file.', 400); }
      if (Number(response.headers.get('content-length')) > MAX_REMOTE_BYTES) { await response.body?.cancel(); throw new RuntimeFailure('invalid_arguments', 'Linked media must be under 32 MB. Upload a local copy to review a larger file.', 413); }
      const reader = response.body?.getReader(); if (!reader) break;
      const chunks: Uint8Array[] = []; let bytes = 0;
      try { while (true) { const part = await reader.read(); if (part.done) break; bytes += part.value.length; if (bytes > MAX_REMOTE_BYTES) { await reader.cancel(); throw new RuntimeFailure('invalid_arguments', 'Linked media must be under 32 MB.', 413); } chunks.push(part.value); } } finally { reader.releaseLock(); }
      return { bytes: Buffer.concat(chunks), mime };
    } finally { await transport.close(); }
  }
  throw new RuntimeFailure('invalid_arguments', 'The media link could not be loaded. Upload the file instead.', 400);
}
