import { pipeline, env } from '@huggingface/transformers';
env.allowLocalModels = false;
if (env.backends.onnx.wasm) { env.backends.onnx.wasm.numThreads = 1; env.backends.onnx.wasm.proxy = false; }
let transcriber: Awaited<ReturnType<typeof createTranscriber>> | null = null;
const createTranscriber = () => pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', { dtype: 'q8', device: 'wasm', progress_callback: (progress: { status: string; progress?: number }) => { if (progress.status === 'progress') self.postMessage({ status: 'progress', message: `Preparing speech model · ${Math.round(progress.progress ?? 0)}%` }); } });
self.onmessage = async (event: MessageEvent<{ audio: Float32Array }>) => {
  try {
    self.postMessage({ status: 'progress', message: 'Preparing local speech recognition…' });
    transcriber ??= await createTranscriber();
    self.postMessage({ status: 'progress', message: 'Transcribing locally…' });
    const result = await transcriber(event.data.audio, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: false, task: 'transcribe' });
    const output = Array.isArray(result) ? result[0] : result;
    self.postMessage({ status: 'done', text: output.text });
  } catch { self.postMessage({ status: 'error', message: 'Local transcription is unavailable. Check your connection for the initial speech-model download, or paste a transcript to continue.' }); }
};
