/* eslint-disable @next/next/no-img-element -- Studio previews render local Blob URLs and original media without optimization. */
'use client';
import { useEffect, useRef, useState } from 'react';
import { AudioLines, Clapperboard, Download, ExternalLink, FileImage, ImageIcon, Loader2, Plus, RotateCw, Save, Search, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { GRID_FILE_LIMIT, gridMediaKind, gridUrl, type GridAsset, type GridKind, type GridAnalysis } from '@/lib/tracegrid/grid/contracts';
import { gridAssetBlob, gridFrames, gridAudio } from '@/lib/tracegrid/grid/browser-media';
import { readApiJson } from '@/lib/tracegrid/api-response';
import { composeReportPdf, saveReportPdf } from '@/lib/tracegrid/report-file';
import { EmailReport } from '@/components/tracegrid/EmailReport';
import { useGrid } from './GridProvider';
import { gridButton, gridInput, gridPanel } from './GridNewsFeed';
const config = { image: { title: 'Imagery', noun: 'image', plural: 'images', description: 'Inspect collected imagery, study visual details and record what you find.', accept: 'image/jpeg,image/png,image/webp,image/gif', formats: 'JPG, PNG, WebP, GIF', Icon: ImageIcon }, audio: { title: 'Audio Studio', noun: 'audio', plural: 'audio files', description: 'Listen closely. Transcribe recordings and review the language in context.', accept: 'audio/*', formats: 'MP3, WAV, M4A, OGG', Icon: AudioLines }, video: { title: 'Video Studio', noun: 'video', plural: 'videos', description: 'Review footage, inspect sampled frames and connect observations to the source.', accept: 'video/*', formats: 'MP4, WebM, MOV', Icon: Clapperboard } };
const readableSize = (size: number) => `${(size / 1024 / 1024).toFixed(1)} MB`;
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('aborted', 'AbortError')); return; }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('aborted', 'AbortError')); }, { once: true });
  });
}
// Reviews leave TraceGrid as protected PDFs only: the server lays them out, locks, certifies and fingerprints them.
function reviewPdf(asset: GridAsset, notes: string, transcript: string) {
  const filename = `${asset.title.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 70)}-review`;
  return composeReportPdf({ kind: 'grid-media-review', title: asset.title, filename, blocks: [
    { text: `Source: ${asset.sourceUrl || asset.url || asset.fileName || 'Local upload'}\nMission: ${asset.missionName || 'Studio media'}\nCollected: ${asset.collectedAt}` },
    { label: 'Manual notes', text: notes || 'No notes.' },
    { label: 'Transcript (review for errors)', text: transcript || 'None supplied.' },
    { label: 'AI analysis', text: asset.analysis ? `${asset.analysis.basis}\nGenerated: ${asset.analysis.generatedAt}\n\n${asset.analysis.text}` : 'No analysis.' },
  ] });
}
async function exportReview(asset: GridAsset, notes: string, transcript: string) {
  try { saveReportPdf(await reviewPdf(asset, notes, transcript)); }
  catch (failure) { toast.error(failure instanceof Error ? failure.message : 'The review PDF could not be prepared.'); }
}
function StudioReview({ asset, onRemove }: { asset: GridAsset; onRemove: () => void }) {
  const grid = useGrid(), settings = config[asset.kind], saveAsset = grid.save;
  const zoomClasses: Record<number, string> = { 50: 'scale-50', 60: 'scale-[.6]', 70: 'scale-[.7]', 80: 'scale-[.8]', 90: 'scale-[.9]', 100: 'scale-100', 110: 'scale-[1.1]', 120: 'scale-[1.2]', 130: 'scale-[1.3]', 140: 'scale-[1.4]', 150: 'scale-150', 160: 'scale-[1.6]', 170: 'scale-[1.7]', 180: 'scale-[1.8]', 190: 'scale-[1.9]', 200: 'scale-200' };
  const [preview, setPreview] = useState(''), [mediaError, setMediaError] = useState(''), [notes, setNotes] = useState(asset.notes || ''), [transcript, setTranscript] = useState(asset.transcript || ''), [question, setQuestion] = useState(asset.kind === 'image' ? 'Describe the visible details, readable text and uncertainties in this image.' : asset.kind === 'video' ? 'Describe the sampled scenes, visible changes and uncertainties. Cite frame timestamps.' : 'Summarize the transcript, identify key statements and note uncertainties.'), [busy, setBusy] = useState(''), [progress, setProgress] = useState(''), [zoom, setZoom] = useState(100), [rotation, setRotation] = useState(0), [metadata, setMetadata] = useState(''), [section, setSection] = useState('notes'), [confirmRemove, setConfirmRemove] = useState(false), [linkSummary, setLinkSummary] = useState(''), [summaryPending, setSummaryPending] = useState(false);
  const worker = useRef<Worker | null>(null), stopTranscription = useRef<(() => void) | null>(null), mounted = useRef(true), media = useRef<HTMLMediaElement | null>(null), current = useRef(asset), drafts = useRef({ notes, transcript }), saveQueue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => { current.current = asset; drafts.current = { notes, transcript }; }, [asset, notes, transcript]);
  const dirty = notes !== (asset.notes || '') || transcript !== (asset.transcript || '');
  useEffect(() => {
    if (asset.file) { const url = URL.createObjectURL(asset.file); setPreview(url); return () => URL.revokeObjectURL(url); }
    setPreview(asset.url || '');
  }, [asset.file, asset.url]);
  useEffect(() => {
    if (asset.kind === 'image') return;
    const url = gridUrl(asset.url) || gridUrl(asset.sourceUrl);
    if (!url) return;
    const controller = new AbortController();
    let cancel = false;
    void (async () => {
      try {
        for (let attempt = 0; attempt < 3 && !cancel; attempt += 1) {
          const data = await readApiJson<{ summaries: Record<string, { text: string | null; pending: boolean }> }>(await fetch('/api/grid/summary', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ url, kind: asset.kind }] }), cache: 'no-store', signal: controller.signal }), 'Summaries are unavailable.');
          if (cancel) return;
          const item = data.summaries?.[url];
          if (item?.text) { setLinkSummary(item.text); setSummaryPending(false); return; }
          if (!item?.pending) { setSummaryPending(false); return; }
          setSummaryPending(true);
          await pause(4000, controller.signal);
        }
      } catch { if (!cancel) setSummaryPending(false); }
    })();
    return () => { cancel = true; controller.abort(); };
  }, [asset.id, asset.kind, asset.sourceUrl, asset.url]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; stopTranscription.current?.(); worker.current?.terminate(); }; }, []);
  // Keep draft notes when navigating between assets/pages; writes remain local to this account.
  useEffect(() => () => { const latest = current.current, values = drafts.current; if (values.notes !== (latest.notes || '') || values.transcript !== (latest.transcript || '')) void saveAsset({ ...latest, ...values }).catch(failure => toast.error(failure.message)); }, [saveAsset]);
  useEffect(() => { if (!dirty && !busy) return; const warn = (event: BeforeUnloadEvent) => event.preventDefault(); window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty, busy]);
  async function save(extra: Partial<GridAsset> = {}) { const next = { ...current.current, ...drafts.current, ...extra }; saveQueue.current = saveQueue.current.catch(() => {}).then(() => grid.save(next)); await saveQueue.current; }
  async function transcribe() {
    setBusy('transcribe'); setProgress('Decoding audio…');
    let cancelled = false;
    stopTranscription.current = () => { cancelled = true; if (mounted.current) setProgress('Stopping transcription…'); };
    try {
      const audio = await gridAudio(await gridAssetBlob(asset));
      if (!mounted.current || cancelled) return;
      const thread = new Worker(new URL('../../../lib/tracegrid/grid/transcribe.worker.ts', import.meta.url), { type: 'module' }); worker.current = thread;
      const text = await new Promise<string>((resolve, reject) => {
        stopTranscription.current = () => { thread.terminate(); reject(new Error('Transcription cancelled. Your saved transcript is unchanged.')); };
        thread.onmessage = event => { if (event.data.status === 'progress') setProgress(event.data.message); if (event.data.status === 'done') resolve(event.data.text); if (event.data.status === 'error') reject(new Error(event.data.message)); };
        thread.onerror = () => reject(new Error('Speech recognition could not start. Paste an existing transcript to continue.'));
        thread.postMessage({ audio }, [audio.buffer]);
      });
      if (!text.trim()) throw new Error('No speech was detected. Review the audio or paste a transcript.');
      setTranscript(text); drafts.current.transcript = text; await save({ transcript: text }); toast.success('Transcript saved. Review it for errors.');
    } catch (failure) { if (mounted.current) toast.error(failure instanceof Error ? failure.message : 'Transcription failed.'); }
    finally { worker.current?.terminate(); worker.current = null; stopTranscription.current = null; setBusy(''); setProgress(''); }
  }
  async function analyze() {
    setBusy('analyze'); setProgress(asset.kind === 'audio' ? 'Analyzing transcript…' : 'Preparing visual samples…');
    // A requested analysis can finish and save for this asset after switching Grid pages.
    const controller = new AbortController();
    try {
      const frames = asset.kind === 'audio' ? [] : await gridFrames(await gridAssetBlob(asset), asset.kind);
      setProgress('Reviewing with TraceGrid AI…');
      const response = await fetch('/api/grid/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(110000)]), body: JSON.stringify({ requestId: crypto.randomUUID(), kind: asset.kind, title: asset.title.slice(0, 300), question, transcript, frames }) });
      const analysis = await readApiJson<GridAnalysis>(response, 'Media analysis is unavailable.');
      await save({ analysis }); setSection('analysis'); toast.success('Analysis saved to this browser.');
    } catch (failure) { if (!controller.signal.aborted) toast.error(failure instanceof Error && /timeout|abort/i.test(failure.name) ? 'The analysis result was not confirmed. It was not automatically repeated.' : failure instanceof Error ? failure.message : 'Analysis failed.'); }
    finally { setBusy(''); setProgress(''); }
  }
  const Icon = settings.Icon;
  return <div className="min-w-0 space-y-4">
    <section className={`${gridPanel} overflow-hidden`} aria-label="Media viewer">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252530] px-4 py-3"><div className="min-w-0"><h3 className="break-words text-sm font-medium">{asset.title}</h3><p className="mt-1 text-[10px] text-[#777789]">{asset.missionName || (asset.origin === 'upload' ? 'Local upload' : 'Source link')}{asset.file && ` · ${readableSize(asset.file.size)}`}</p></div><Icon className="size-4 shrink-0 text-violet-300" /></div>
      <div className="flex min-h-64 items-center justify-center overflow-auto bg-black/40 p-4 md:min-h-80">
        {mediaError ? <p role="status" className="max-w-sm text-center text-xs leading-6 text-[#8d8d9b]">{mediaError}</p> : !preview ? <Icon className="size-14 text-[#30303a]" /> : asset.kind === 'image' ? <img src={preview} alt={asset.title} referrerPolicy="no-referrer" onLoad={event => setMetadata(`${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight} px`)} onError={() => setMediaError('The image could not be displayed. The source may have expired; upload the original image to inspect it.')} className={`max-h-[480px] max-w-full object-contain transition-transform ${zoomClasses[zoom]} ${['rotate-0', 'rotate-90', 'rotate-180', 'rotate-270'][(rotation / 90) % 4]}`} /> : asset.kind === 'video' ? <video key={preview} ref={element => { media.current = element; }} src={preview} controls playsInline preload="metadata" onLoadedMetadata={event => setMetadata(`${event.currentTarget.videoWidth} × ${event.currentTarget.videoHeight} px · ${Math.round(event.currentTarget.duration)} sec`)} onError={() => setMediaError('The video is unavailable or uses an unsupported format. Open its source or upload an MP4/WebM copy.')} className="max-h-[480px] w-full rounded-lg" /> : <div className="w-full max-w-lg py-8"><AudioLines className="mx-auto mb-6 size-14 text-violet-400/60" /><audio key={preview} ref={element => { media.current = element; }} src={preview} controls preload="metadata" onLoadedMetadata={event => setMetadata(`${Math.round(event.currentTarget.duration)} sec`)} onError={() => setMediaError('The recording could not be played. Open its source or upload a supported audio file.')} className="w-full" /><p className="mt-4 text-center text-[10px] text-[#626272]">Listen to the original before reviewing its transcript.</p></div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#252530] px-4 py-3"><span className="text-[10px] text-[#777789]">{metadata || 'Original source media'}</span>{asset.kind === 'image' ? <div className="flex items-center gap-3"><label className="flex items-center gap-2 text-[10px] text-[#8d8d9b]">Zoom<input aria-label="Image zoom" type="range" min="50" max="200" step="10" value={zoom} onChange={event => setZoom(Number(event.target.value))} className="w-20 accent-violet-400" /><span className="w-8">{zoom}%</span></label><button type="button" onClick={() => setRotation(value => value + 90)} aria-label="Rotate image" className="rounded p-1.5 text-[#8d8d9b] hover:bg-white/5"><RotateCw className="size-3.5" /></button><button type="button" onClick={() => { setZoom(100); setRotation(0); }} className="text-[10px] text-violet-300">Reset</button></div> : <label className="text-[10px] text-[#8d8d9b]">Playback <select aria-label="Playback speed" defaultValue="1" onChange={event => { if (media.current) media.current.playbackRate = Number(event.target.value); }} className="ml-2 rounded border border-[#30303a] bg-[#111118] p-1">{[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select></label>}</div>
    </section>
    {asset.kind !== 'image' && (linkSummary || summaryPending) && <p role="status" className="text-xs leading-5 text-[#8d8d9b]">{summaryPending && !linkSummary ? 'Preparing a summary of this source link…' : linkSummary}{linkSummary && <span className="mt-1 block text-[10px] text-[#626272]">Derived summary · not a quotation from the source.</span>}</p>}
    <div className="flex flex-wrap gap-2">{asset.sourceUrl && <a href={asset.sourceUrl} target="_blank" rel="noopener noreferrer" className={gridButton}><ExternalLink className="size-3.5" />Open source</a>}<button type="button" onClick={() => void exportReview(asset, notes, transcript)} className={gridButton}><Download className="size-3.5" />Export review</button><EmailReport prepare={() => reviewPdf(asset, notes, transcript)} buttonClassName={gridButton} />{asset.origin !== 'mission' && <button type="button" disabled={Boolean(busy)} onClick={() => setConfirmRemove(true)} className={`${gridButton} ml-auto`}><Trash2 className="size-3.5" />Remove</button>}</div>
    {confirmRemove && <div className={`${gridPanel} flex flex-wrap items-center gap-3 p-4 text-xs`} role="alert"><p className="flex-1">Remove this local media and its saved review?</p><button type="button" className={gridButton} onClick={() => setConfirmRemove(false)}>Keep media</button><button type="button" className={`${gridButton} text-rose-300`} onClick={() => { drafts.current = { notes: asset.notes || '', transcript: asset.transcript || '' }; onRemove(); }}>Remove media</button></div>}
    <section className={`${gridPanel} p-4`} aria-label="Media review">
      <div role="tablist" aria-label="Review sections" className="mb-4 flex gap-4 border-b border-[#252530]">{[{ id: 'notes', name: 'Manual review' }, ...(asset.kind === 'image' ? [] : [{ id: 'transcript', name: 'Transcript' }]), { id: 'analysis', name: 'AI analysis' }].map(tab => <button key={tab.id} role="tab" type="button" aria-selected={section === tab.id} onClick={() => setSection(tab.id)} className={`border-b-2 pb-3 text-xs ${section === tab.id ? 'border-violet-400 text-violet-200' : 'border-transparent text-[#777789]'}`}>{tab.name}</button>)}</div>
      {section === 'notes' && <div className="space-y-3"><label className="block text-xs text-[#8d8d9b]">Observations & source notes<textarea value={notes} maxLength={20000} onChange={event => setNotes(event.target.value)} placeholder="Record what you observe, timestamps, source context and questions to verify…" className={`${gridInput} mt-2 min-h-36 resize-y leading-6`} /></label><div className="flex items-center justify-between gap-3"><span className="text-[10px] text-[#777789]">{dirty ? 'Unsaved edits' : 'Notes saved locally for this account'}</span><button type="button" onClick={() => void save().then(() => toast.success('Review saved.')).catch(failure => toast.error(failure.message))} className={gridButton}><Save className="size-3.5" />Save review</button></div></div>}
      {section === 'transcript' && <div className="space-y-3"><p className="text-xs leading-5 text-[#8d8d9b]">Transcribe clips up to 10 minutes locally, or paste an existing transcript. The first use downloads a speech model; recordings stay in your browser during transcription. Review names and quotes for accuracy.</p><button type="button" disabled={Boolean(busy)} onClick={() => void transcribe()} className={gridButton}>{busy === 'transcribe' ? <Loader2 className="size-3.5 animate-spin" /> : <AudioLines className="size-3.5" />}Transcribe locally</button><textarea aria-label="Media transcript" value={transcript} maxLength={50000} onChange={event => setTranscript(event.target.value)} placeholder="Paste or generate a transcript, then correct any errors before AI review…" className={`${gridInput} min-h-44 resize-y leading-6`} /><button type="button" onClick={() => void save().then(() => toast.success('Transcript saved.')).catch(failure => toast.error(failure.message))} className={gridButton}><Save className="size-3.5" />Save transcript</button></div>}
      {section === 'analysis' && <div className="space-y-4"><p className="text-xs leading-5 text-[#8d8d9b]">{asset.kind === 'image' ? 'Review the visible content of this image.' : asset.kind === 'video' ? 'Review six frames sampled across the video. Add a transcript to include spoken content.' : 'Analyze the transcript content. This does not assess voice identity or acoustic properties.'} AI analysis uses your workspace credits and sends only the prepared image, frames or transcript when you select Analyze.</p><label className="block text-xs text-[#8d8d9b]">Analysis question<textarea value={question} maxLength={2000} onChange={event => setQuestion(event.target.value)} className={`${gridInput} mt-2 min-h-20 resize-y`} /></label><button type="button" disabled={Boolean(busy) || !question.trim() || (asset.kind === 'audio' && !transcript.trim())} onClick={() => void analyze()} className="inline-flex items-center gap-2 rounded-lg border border-violet-400/35 bg-violet-500/15 px-4 py-2.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-40">{busy === 'analyze' ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}Analyze {asset.kind === 'audio' ? 'transcript' : settings.noun}</button>{asset.kind === 'audio' && !transcript.trim() && <p className="text-[11px] text-amber-200">Add or generate a transcript in the Transcript section first.</p>}{asset.analysis && <div className="rounded-lg border border-violet-400/20 bg-violet-400/5 p-4"><p className="mb-2 text-[10px] text-violet-300">{asset.analysis.basis} · {new Date(asset.analysis.generatedAt).toLocaleString()}</p><p className="whitespace-pre-wrap break-words text-sm leading-7 text-[#d2d2df]">{asset.analysis.text}</p><p className="mt-4 text-[10px] text-[#777789]">AI interpretation · review against the original source.</p></div>}</div>}
      {busy && <div role="status" className="mt-4 flex items-center gap-2 text-xs text-violet-300"><Loader2 className="size-3.5 animate-spin" />{progress}{busy === 'transcribe' && <button type="button" onClick={() => stopTranscription.current?.()} className="ml-auto text-xs text-[#8d8d9b] hover:text-white">Cancel transcription</button>}</div>}
    </section>
  </div>;
}
export function GridMediaStudio({ kind }: { kind: GridKind }) {
  const grid = useGrid(), settings = config[kind], Icon = settings.Icon;
  const [selected, setSelected] = useState<string | null>(null), [query, setQuery] = useState(''), [source, setSource] = useState('all'), [linkOpen, setLinkOpen] = useState(false), [link, setLink] = useState(''), [adding, setAdding] = useState(false), [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const items = grid.assets.filter(asset => asset.kind === kind && `${asset.title} ${asset.missionName || ''}`.toLowerCase().includes(query.toLowerCase()) && (source === 'all' || source === 'local' && asset.origin !== 'mission' || asset.missionId === source));
  const asset = grid.assets.find(item => item.id === selected && item.kind === kind);
  async function upload(files: FileList | File[] | null) {
    if (adding || !files?.length) return; setAdding(true);
    try {
      const batch = Array.from(files);
      if (batch.length > 10) throw new Error('Add up to 10 files at a time.');
      if (grid.assets.filter(item => item.origin !== 'mission').length + batch.length > 40) throw new Error('This local library holds up to 40 media files. Remove older files first.');
      const total = grid.assets.reduce((size, item) => size + (item.file?.size || 0), 0) + batch.reduce((size, file) => size + file.size, 0);
      if (total > 300 * 1024 * 1024) throw new Error('The local library limit is 300 MB. Remove older media before adding more.');
      for (const file of batch) if (file.size > GRID_FILE_LIMIT || !file.size || gridMediaKind(file.name, file.type) !== kind || /svg/i.test(file.type + file.name)) throw new Error(`Choose ${settings.formats} files up to 100 MB each.`);
      for (const file of batch) { const item: GridAsset = { id: crypto.randomUUID(), kind, title: file.name, file, fileName: file.name, mime: file.type, collectedAt: new Date().toISOString(), origin: 'upload' }; await grid.save(item); setSelected(item.id); }
      toast.success(`${batch.length === 1 ? 'Media' : `${batch.length} files`} added to this browser.`);
    } catch (failure) { toast.error(failure instanceof Error ? failure.message : 'Files could not be added.'); }
    finally { setAdding(false); if (input.current) input.current.value = ''; }
  }
  async function addLink() {
    if (adding) return;
    if (grid.assets.filter(item => item.origin !== 'mission').length >= 40) { toast.error('This local library holds up to 40 media items. Remove older media first.'); return; }
    const url = gridUrl(link); if (!url) { toast.error('Enter a public HTTPS media link without credentials.'); return; }
    setAdding(true);
    try { const item: GridAsset = { id: crypto.randomUUID(), kind, title: decodeURIComponent(new URL(url).pathname.split('/').pop() || `${settings.noun} source`).slice(0, 250), url, sourceUrl: url, collectedAt: new Date().toISOString(), origin: 'link' }; await grid.save(item); setSelected(item.id); setLink(''); setLinkOpen(false); }
    catch (failure) { toast.error(failure instanceof Error ? failure.message : 'The link could not be saved.'); }
    finally { setAdding(false); }
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold">{settings.title}</h2><p className="mt-1 text-xs leading-5 text-[#8d8d9b]">{settings.description}</p></div><div className="flex gap-2"><button type="button" onClick={() => setLinkOpen(value => !value)} className={gridButton}><Plus className="size-3.5" />Add link</button><button type="button" disabled={adding} onClick={() => input.current?.click()} className={`${gridButton} border-violet-400/30 bg-violet-400/10 text-violet-200`}><Upload className="size-3.5" />Upload</button></div></div>
    <input ref={input} type="file" accept={settings.accept} multiple aria-label={`Upload ${settings.plural}`} onChange={event => void upload(event.target.files)} className="sr-only" />
    {linkOpen && <form onSubmit={event => { event.preventDefault(); void addLink(); }} className={`${gridPanel} flex flex-wrap items-end gap-3 p-4`}><label className="min-w-0 flex-1 text-xs text-[#8d8d9b]">Direct public {settings.noun} URL<input autoFocus value={link} onChange={event => setLink(event.target.value)} placeholder="https://…" className={`${gridInput} mt-2`} /></label><button disabled={adding || !link.trim()} className={gridButton}>Add to studio</button><button type="button" aria-label="Close link form" onClick={() => setLinkOpen(false)} className={gridButton}><X className="size-4" /></button></form>}
    {(grid.error || grid.localError) && <p role="alert" className="rounded-lg border border-amber-400/20 p-3 text-xs leading-5 text-amber-200">{grid.error} {grid.localError}</p>}
    <div className="grid items-start gap-5 xl:grid-cols-[270px_1fr]">
      <aside className={`${gridPanel} space-y-4 p-4`}>
        <div className="flex items-center justify-between"><h3 className="text-xs font-medium">Media library <span className="ml-1 text-[#626272]">{items.length}</span></h3><button type="button" onClick={() => void grid.refresh()} disabled={grid.loading} className="text-[10px] text-violet-300 disabled:opacity-40">{grid.loading ? 'Loading…' : 'Refresh'}</button></div>
        <label className="relative block"><Search className="absolute left-3 top-3 size-3.5 text-[#626272]" /><input aria-label="Search media library" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Find ${settings.plural}…`} className={`${gridInput} pl-9 text-xs`} /></label>
        <select value={source} onChange={event => setSource(event.target.value)} aria-label="Media source" className={`${gridInput} text-xs`}><option value="all">All media</option><option value="local">Local studio media</option>{grid.missions.map(mission => <option key={mission.id} value={mission.id}>{mission.name}</option>)}</select>
        <div className="max-h-[440px] space-y-2 overflow-auto">{items.length ? items.map(item => <button key={item.id} type="button" onClick={() => setSelected(item.id)} aria-pressed={selected === item.id} className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left ${selected === item.id ? 'border-violet-400/40 bg-violet-400/10' : 'border-[#252530] hover:border-[#414154]'}`}><div className="rounded-lg bg-white/5 p-2 text-violet-300"><Icon className="size-4" /></div><span className="min-w-0"><span className="block truncate text-xs text-[#d2d2df]">{item.title}</span><span className="mt-1 block truncate text-[10px] text-[#777789]">{item.missionName || (item.origin === 'upload' ? 'Local upload' : 'Source link')}{item.analysis ? ' · Reviewed' : ''}</span></span></button>) : <p className="py-6 text-center text-xs leading-6 text-[#626272]">{grid.loading ? 'Reading saved mission media…' : query || source !== 'all' ? 'No media matches these filters.' : `Your collected ${settings.plural} and uploads will appear here.`}</p>}</div>
        <div onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); void upload(event.dataTransfer.files); }} className={`rounded-lg border border-dashed p-4 text-center ${dragging ? 'border-violet-400 bg-violet-400/10' : 'border-[#353542]'}`}><Upload className="mx-auto mb-2 size-5 text-[#626272]" /><button type="button" disabled={adding} onClick={() => input.current?.click()} className="text-xs text-violet-300">{adding ? 'Saving media…' : `Drop ${settings.plural} or browse`}</button><p className="mt-2 text-[9px] leading-5 text-[#626272]">{settings.formats}<br />Up to 100 MB per file</p></div>
        <p className="text-[10px] leading-5 text-[#626272]">Uploads, transcripts and reviews are saved in this browser for your account. Export reviews to keep a separate copy.</p>
      </aside>
      {asset ? <StudioReview key={asset.id} asset={asset} onRemove={() => void grid.remove(asset).then(() => { setSelected(null); toast.success('Local media removed.'); }).catch(failure => toast.error(failure.message))} /> : <section className={`${gridPanel} flex min-h-[480px] flex-col items-center justify-center px-6 py-12 text-center`}><div className="mb-6 rounded-2xl border border-violet-400/15 bg-violet-400/5 p-6"><Icon className="size-10 text-violet-300/70" /></div><p className="mb-2 font-mono text-[9px] uppercase tracking-[0.18em] text-violet-300/70">{settings.title} / Ready to review</p><h3 className="text-lg font-medium">A closer look starts here</h3><p className="mt-3 max-w-sm text-sm leading-6 text-[#8d8d9b]">Select media from a mission, add a public source link, or upload a file to begin your review.</p><button type="button" onClick={() => input.current?.click()} className={`${gridButton} mt-6`}><FileImage className="size-3.5" />Choose {settings.noun}</button><div className="mt-10 flex flex-wrap justify-center gap-5 text-[10px] text-[#626272]"><span>Source context</span><span>Manual observations</span><span>AI-assisted analysis</span></div></section>}
    </div>
  </div>;
}
