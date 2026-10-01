'use client';
import type { GridAsset } from './contracts';
import { readApiJson } from '../api-response';
export async function gridAssetBlob(asset: GridAsset): Promise<Blob> {
  if (asset.file) return asset.file;
  if (!asset.url) throw new Error('Add a media file first.');
  const response = await fetch('/api/grid/media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: asset.url }) });
  if (!response.ok) await readApiJson(response, 'The media could not be loaded. Upload the original file instead.');
  return response.blob();
}
function eventOnce(element: HTMLMediaElement, name: string) {
  return new Promise<void>((resolve, reject) => {
    const clear = () => { clearTimeout(timer); element.removeEventListener(name, success); element.removeEventListener('error', failure); };
    const success = () => { clear(); resolve(); }, failure = () => { clear(); reject(new Error('This format cannot be decoded in your browser. Try an MP4 video or WAV/MP3 audio file.')); };
    const timer = setTimeout(() => { clear(); reject(new Error('Media loading timed out. Try a smaller local file.')); }, 20000);
    element.addEventListener(name, success, { once: true }); element.addEventListener('error', failure, { once: true });
  });
}
function jpeg(source: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d'); if (!context) throw new Error('Image processing is unavailable in this browser.');
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
}
export async function gridFrames(blob: Blob, kind: 'image' | 'video') {
  if (kind === 'image') { const image = await createImageBitmap(blob); try { return [{ data: jpeg(image, image.width, image.height), at: null }]; } finally { image.close(); } }
  const url = URL.createObjectURL(blob), video = document.createElement('video'); video.preload = 'auto'; video.muted = true;
  try {
    const loaded = eventOnce(video, 'loadeddata'); video.src = url; video.load(); await loaded;
    if (!Number.isFinite(video.duration) || !video.duration) throw new Error('Video duration is unavailable. Upload a playable file.');
    const frames: { data: string; at: number }[] = [];
    for (let index = 0; index < 6; index++) {
      const at = Math.min(Math.max(video.duration - 0.1, 0), video.duration * (index + 0.5) / 6);
      if (Math.abs(video.currentTime - at) > 0.001) { const seeked = eventOnce(video, 'seeked'); video.currentTime = at; await seeked; }
      frames.push({ data: jpeg(video, video.videoWidth, video.videoHeight), at });
    }
    return frames;
  } finally { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); }
}
export async function gridAudio(blob: Blob) {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    if (decoded.duration > 600) throw new Error('Local transcription supports clips up to 10 minutes. Use a shorter clip or paste a transcript.');
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000), source = offline.createBufferSource();
    source.buffer = decoded; source.connect(offline.destination); source.start();
    return (await offline.startRendering()).getChannelData(0);
  } finally { await context.close(); }
}
