// Films a canvas as it is being drawn.

// MP4 first: it is the one every phone and chat app can play.
const KINDS = ['video/mp4;codecs=avc1', 'video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

export const kind = globalThis.MediaRecorder && HTMLCanvasElement.prototype.captureStream
  ? KINDS.find(k => MediaRecorder.isTypeSupported(k)) : undefined;

// Starts at once. Call what it returns to stop and get the film, or false to throw it away.
export function shoot(canvas) {
  const parts = [], stream = canvas.captureStream(60);
  const rec = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: 18e6 });
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
  rec.start();
  return keep => new Promise((ok, no) => {
    rec.onerror = no;
    rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); ok(keep === false ? null : new Blob(parts, { type: kind.split(';')[0] })); };
    rec.stop();
  });
}
