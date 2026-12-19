// Saint Score 보컬 분리: Meta Demucs v4(htdemucs)를 브라우저 안에서 돌려 보컬만 뽑음. 음원은 기기 밖으로 나가지 않음.
// 무거운 계산은 sep-worker.mjs(Web Worker)에서 해서 화면이 멈추지 않음. 취소하면 작업자를 끝내고 다음에 새로 만듦.
let worker = null;
function getWorker() { return worker ??= new Worker(new URL('sep-worker.mjs', import.meta.url), { type: 'module' }); }

// buf: AudioBuffer → { vocals, bass, other: AudioBuffer(모노 44.1kHz), drums: Float32Array, rate, share: 보컬 에너지 비율, backend }
export async function separateVocals(buf, { status = () => {}, cancelled = () => false } = {}) {
  const rate = 44100, len = Math.ceil(buf.duration * rate);
  const off = new OfflineAudioContext(2, len, rate);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const st = await off.startRendering();
  const left = st.getChannelData(0).slice(), right = st.getChannelData(1).slice();
  const w = getWorker();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => { if (cancelled()) { stop(); worker?.terminate(); worker = null; reject(Error('분석 취소')); } }, 300);
    const stop = () => { clearInterval(timer); w.onmessage = null; w.onerror = null; };
    w.onmessage = ({ data }) => {
      if (data.type === 'status') { if (!cancelled()) status(data.text); return; }
      stop();
      if (data.type === 'error') return reject(Error(data.message));
      const ab = x => { const b = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: rate }); b.copyToChannel(x, 0); return b; };
      resolve({ vocals: ab(data.vocals), bass: ab(data.bass), other: ab(data.other), drums: data.drums, rate, share: data.share, backend: data.backend });
    };
    w.onerror = e => { stop(); worker?.terminate(); worker = null; reject(Error(e.message || '보컬 분리 작업자 오류')); };
    w.postMessage({ type: 'separate', left, right }, [left.buffer, right.buffer]);
  });
}
