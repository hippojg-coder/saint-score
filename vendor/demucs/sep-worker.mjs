// Saint Score 보컬 분리 작업자(Web Worker): 화면이 멈추지 않게 분리 계산은 여기서.
// Meta Demucs v4(htdemucs)를 브라우저 안에서 돌려 보컬만 뽑음. 음원은 밖으로 나가지 않음.
// 모델(약 180MB)은 GitHub 파일 크기 제한 때문에 두 조각으로 나눠 두고, 처음 한 번 받은 뒤 브라우저 캐시에 보관.
import * as ort from '../ort/ort.webgpu.min.mjs';
import { DemucsProcessor } from './processor.js';

// 모델은 Hugging Face(모델 파일 배포 전용, 무료)에서 받음. 커밋을 고정하고 SHA-256으로 내용을 확인함.
// Hugging Face가 안 되면 우리 사이트에 둔 예비 사본(GitHub 파일 크기 제한 때문에 두 조각)으로 받음.
const HF_URL = 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/92e33df61cfc9eb820272aaa62d2ef6dcf4d950d/htdemucs_embedded.onnx';
const SHA256 = 'e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077';
const PARTS = ['htdemucs.onnx.part1', 'htdemucs.onnx.part2'].map(p => new URL(p, import.meta.url).href);
const TOTAL = 180534758;
const CACHE = 'saint-score-models-v1';
ort.env.wasm.wasmPaths = new URL('../ort/', import.meta.url).href;
ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

async function dropCache(url) { try { await (await caches.open(CACHE)).delete(url); } catch { /* 무시 */ } }
async function fetchPart(url, onBytes) {
  let cache = null;
  try { cache = await caches.open(CACHE); const hit = await cache.match(url); if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); onBytes(b.length); return b; } } catch { cache = null; }
  const res = await fetch(url);
  if (!res.ok) throw Error('보컬 분리 모델을 받지 못했어요 (' + res.status + ')');
  const reader = res.body.getReader(), chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onBytes(value.length); }
  const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  try { if (cache) await cache.put(url, new Response(out)); } catch { /* 저장 공간 부족 등: 다음에 다시 받으면 됨 */ }
  return out;
}

let procPromise = null, backend = '';
async function getProcessor(status) {
  if (procPromise) return procPromise;
  procPromise = (async () => {
    let got = 0;
    const tick = n => { got += n; status(`보컬 분리 모델 준비 중… ${Math.round(got / 1048576)} / ${Math.round(TOTAL / 1048576)}MB (처음 한 번만 받아요)`); };
    const sha = async u8 => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u8))].map(x => x.toString(16).padStart(2, '0')).join('');
    let model = null;
    try {
      model = await fetchPart(HF_URL, tick);
      if (model.length !== TOTAL || await sha(model) !== SHA256) { await dropCache(HF_URL); throw Error('모델 파일 확인 실패'); }
    } catch {
      got = 0; model = null;
      const parts = [];
      for (const u of PARTS) parts.push(await fetchPart(u, tick));
      model = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0;
      for (const p of parts) { model.set(p, o); o += p.length; }
      parts.length = 0;
      if (model.length !== TOTAL || await sha(model) !== SHA256) { for (const u of PARTS) await dropCache(u); throw Error('보컬 분리 모델 파일이 손상됐어요. 다시 시도해 주세요.'); }
    }
    status('보컬 분리 모델 여는 중…');
    const make = eps => { const p = new DemucsProcessor({ ort, sessionOptions: { executionProviders: eps } }); return p.loadModel(model.buffer).then(() => p); };
    let proc = null;
    let gpuOk = false; // 소프트웨어로 흉내 내는 그래픽(가속 없음)은 오히려 훨씬 느려서 제외
    try { const ad = await globalThis.navigator?.gpu?.requestAdapter(); gpuOk = !!ad && !(ad.info?.isFallbackAdapter ?? ad.isFallbackAdapter) && !/swiftshader|llvmpipe|software/i.test([ad.info?.vendor, ad.info?.architecture, ad.info?.description].join(' ')); } catch { gpuOk = false; }
    if (gpuOk) { try { proc = await make(['webgpu']); backend = 'webgpu'; } catch { proc = null; } }
    if (!proc) { proc = await make(['wasm']); backend = 'wasm'; }
    return proc;
  })().catch(e => { procPromise = null; throw e; });
  return procPromise;
}


let busy = false;
self.onmessage = async ({ data }) => {
  if (data.type !== 'separate' || busy) return;
  busy = true;
  const status = text => self.postMessage({ type: 'status', text });
  try {
    const proc = await getProcessor(status);
    const slow = backend === 'wasm' ? ' · 이 기기는 그래픽 가속(WebGPU)이 없어 시간이 좀 걸려요' : '';
    const t0 = performance.now();
    proc.onProgress = ({ progress }) => {
      const el = (performance.now() - t0) / 1000, left = progress > 0 ? el / progress - el : 0;
      status(`보컬 분리 중 ${Math.round(progress * 100)}%` + (progress > 0.05 && progress < 1 ? ` · 약 ${Math.ceil(left)}초 남음` : '') + slow);
    };
    status('보컬 분리 중 0%' + slow);
    const { left: L, right: R } = data;
    const out = await proc.separate(L, R);
    const n = L.length, mono = st => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (st.left[i] + st.right[i]) / 2; return x; };
    const vocals = mono(out.vocals), bass = mono(out.bass), other = mono(out.other), drums = mono(out.drums);
    let ev = 0, et = 0;
    for (let i = 0; i < n; i++) { ev += vocals[i] * vocals[i]; const m = (L[i] + R[i]) / 2; et += m * m; }
    self.postMessage({ type: 'done', vocals, bass, other, drums, share: et > 0 ? ev / et : 0, backend }, [vocals.buffer, bass.buffer, other.buffer, drums.buffer]);
  } catch (e) { self.postMessage({ type: 'error', message: e?.message || String(e) }); }
  busy = false;
};
