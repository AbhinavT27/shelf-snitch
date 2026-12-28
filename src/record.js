// Records the stage, labels and clicks included, as a video file.
import { tap } from './sound.js';

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;

export function record(canvas) {
  const kind = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
  const stream = canvas.captureStream(30), sound = tap(); sound?.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  const r = new MediaRecorder(stream, { ...(kind && { mimeType: kind }), videoBitsPerSecond: 12e6 }), parts = [];
  r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const done = new Promise((ok) => { r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); sound?.off(); const type = r.mimeType || kind || 'video/webm'; ok({ blob: new Blob(parts, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' }); }; });
  r.start(500);
  return { stop: () => { if (r.state !== 'inactive') r.stop(); return done; } };
}

export function save(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
