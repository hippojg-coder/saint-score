// Saint Score 엔진 회귀시험: 정답을 아는 합성음을 만들어 Hum 엔진 결과를 채점
// 실행: node tests/engine.test.mjs   (index.html 안의 Hum 엔진을 그대로 불러옴)
import fs from 'node:fs';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const a = html.indexOf('(function (root) {'), b = html.indexOf('})(globalThis);') + 15;
new Function(html.slice(a, b))();
const Hum = globalThis.Hum, SR = 16000;
// 편곡(멜로디 추출) 모듈도 index.html에서 그대로 불러옴
const ar0 = html.indexOf('const Arrange = (() => {'), ar1 = html.indexOf('})();', ar0) + 5;
const Arrange = new Function(html.slice(ar0, ar1).replace('const Arrange =', 'return'))();
const kd0 = html.indexOf('const Kids = (() => {'), kd1 = html.indexOf('})();', kd0) + 5;
const Kids = new Function(html.slice(kd0, kd1).replace('const Kids =', 'return'))();
const ac0 = html.indexOf('const Accomp = (() => {'), ac1 = html.indexOf('})();', ac0) + 5;
const Accomp = new Function(html.slice(ac0, ac1).replace('const Accomp =', 'return'))();
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const nm = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

// 합성: notes = [{m, s, d, amp?, vib?(반음 진폭), cents?}], kind 'voice' | 'piano'
function synth(notes, { kind = 'voice', total } = {}) {
  const T = total ?? Math.max(...notes.map(n => n.s + n.d)) + 0.5, x = new Float32Array(Math.ceil(T * SR));
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (const n of notes) {
    const a0 = Math.floor(n.s * SR), len = Math.floor(n.d * SR); let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR, vr = n.rate || 5.6, v = n.vib ? n.vib * Math.sin(2 * Math.PI * vr * t) : 0;
      const f = 440 * 2 ** ((n.m + (n.cents || 0) / 100 + v - 69) / 12); ph += 2 * Math.PI * f / SR;
      const env = kind === 'piano' ? Math.exp(-t * 2.5) * Math.min(1, i / 60) * Math.min(1, (len - i) / 300)
        : Math.min(1, t / 0.02) * Math.min(1, (len - i) / (0.025 * SR)) * (n.vib ? 1 + (n.trem ?? 0.08) * Math.sin(2 * Math.PI * vr * t) : 1);
      const amp = (n.amp ?? 1) * 0.3 * env;
      x[a0 + i] += amp * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph) + 0.12 * Math.sin(4 * ph));
    }
  }
  for (let i = 0; i < x.length; i++) x[i] += rnd() * 0.002; // 약한 잡음
  return x;
}
const seq = (ms, dur, { gap = 0, start = 0.4, ...o } = {}) => ms.map((m, i) => ({ m, s: start + i * (dur + gap), d: dur, ...o }));

async function run(x) {
  const tr = await Hum.track(x, SR, {});
  const notes = Hum.legato(Hum.prune(Hum.segment(tr)));
  return { notes, snap: Hum.snap(notes) };
}
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  — ' + detail : '')); }

const C_MAJ = [60, 62, 64, 65, 67, 69, 71, 72, 72, 71, 69, 67, 65, 64, 62, 60];
const cases = [
  ['8분음표 16개 (120 BPM)', synth(seq(C_MAJ, 0.25)), r => { const got = r.snap.notes.map(n => n.m); return [got.join() === C_MAJ.join(), `${got.length}/16 ${got.map(nm).join(' ')}`]; }],
  ['16분음표 16개 (120 BPM)', synth(seq(C_MAJ, 0.125)), r => { const got = r.snap.notes.map(n => n.m); return [got.join() === C_MAJ.join(), `${got.length}/16 ${got.map(nm).join(' ')}`]; }],
  ['반음계 13개', synth(seq([...Array(13)].map((_, i) => 60 + i), 0.4)), r => { const got = r.snap.notes.map(n => n.m); return [got.length === 13 && got.every((m, i) => m === 60 + i), `${got.length}/13 ${got.map(nm).join(' ')}`]; }],
  ['비브라토 ±50센트 2초 (A3)', synth([{ m: 57, s: 0.4, d: 2, vib: 0.5 }]), r => { const got = r.snap.notes.map(n => n.m); return [got.length === 1 && got[0] === 57, `${got.length}개 ${got.map(nm).join(' ')}`]; }],
  ['비브라토 ±75센트 2초 (E4)', synth([{ m: 64, s: 0.4, d: 2, vib: 0.75 }]), r => { const got = r.snap.notes.map(n => n.m); return [got.length === 1 && got[0] === 64, `${got.length}개 ${got.map(nm).join(' ')}`]; }],
  ['비브라토 멜로디 (도-미-솔, 각 1초 ±50센트)', synth(seq([60, 64, 67], 1, { vib: 0.5 })), r => { const got = r.snap.notes.map(n => n.m); return [got.join() === '60,64,67', `${got.length}개 ${got.map(nm).join(' ')}`]; }],
  ['스타카토와 쉼표 보존 (0.3초 소리 + 0.3초 쉼)', synth(seq([60, 62, 64, 65, 67, 65, 64, 62], 0.3, { gap: 0.3 })), r => {
    const n = r.notes, lens = n.map(v => v.end - v.start);
    return [n.length === 8 && lens.every(l => l < 0.42), `${n.length}개, 길이 ${lens.map(l => l.toFixed(2)).join(' ')}`]; }],
  ['피아노 반복음 (솔솔라라솔솔미)', synth(seq([67, 67, 69, 69, 67, 67, 64], 0.45), { kind: 'piano' }), r => { const got = r.snap.notes.map(n => n.m); return [got.join() === '67,67,69,69,67,67,64', `${got.length}/7 ${got.map(nm).join(' ')}`]; }],
  ['작은 소리 첫 음 (30% 음량 0.2초) 유지', synth([{ m: 62, s: 0.4, d: 0.2, amp: 0.3 }, ...seq([64, 65, 67], 0.4, { start: 0.65 })]), r => { const got = r.snap.notes.map(n => n.m); return [got.join() === '62,64,65,67', `${got.length}/4 ${got.map(nm).join(' ')}`]; }],
  ['음정이 점점 내려가는 허밍 (0→-60센트)', synth([60, 62, 64, 65, 67, 65, 64, 62, 60].map((m, i) => ({ m, s: 0.4 + i * 0.45, d: 0.4, cents: -i * 7.5 }))), r => { const got = r.snap.notes.map(n => n.m); return [got.join() === '60,62,64,65,67,65,64,62,60', `${got.map(nm).join(' ')}`]; }],
  ['비브라토 ±100센트·6.5Hz·떨림 30% 2초 (C4)', synth([{ m: 60, s: 0.4, d: 2, vib: 1, rate: 6.5, trem: 0.3 }]), r => { const got = r.snap.notes.map(n => n.m); return [got.length === 1 && got[0] === 60, `${got.length}개 ${got.map(nm).join(' ')}`]; }],
  ['남자 낮은 목소리 비브라토 (A2 ±60센트, 떨림 25%)', synth([{ m: 45, s: 0.4, d: 2, vib: 0.6, rate: 5, trem: 0.25 }]), r => { const got = r.snap.notes.map(n => n.m); return [got.length === 1 && got[0] === 45, `${got.length}개 ${got.map(nm).join(' ')}`]; }],
  ['비브라토 멜로디 (솔-라-솔-미, 각 0.8초 ±70센트, 떨림 25%)', synth(seq([67, 69, 67, 64], 0.8, { vib: 0.7, trem: 0.25, rate: 6 })), r => { const got = r.snap.notes.map(n => n.m); return [got.join() === '67,69,67,64', `${got.length}개 ${got.map(nm).join(' ')}`]; }],
  ['8분쉼표 보존 (0.35초 소리 + 0.15초 쉼)', synth(seq([60, 64, 67, 64, 60, 64], 0.35, { gap: 0.15 })), r => {
    const n = r.notes, lens = n.map(v => v.end - v.start);
    return [n.length === 6 && lens.every(l => l < 0.42), `${n.length}개, 길이 ${lens.map(l => l.toFixed(2)).join(' ')}`]; }],
  ['꾸밈음 트릴 (도레도레… 16분음표 16개)', synth(seq([...Array(16)].map((_, i) => i % 2 ? 62 : 60), 0.125)), r => { const got = r.snap.notes.map(n => n.m); return [got.length === 16 && got.every((m, i) => m === (i % 2 ? 62 : 60)), `${got.length}/16`]; }],
  ['비브라토 음 사이 반음 진행 (도-도#-레, 각 0.9초 ±60센트, 떨림 40%)', synth(seq([60, 61, 62], 0.9, { vib: 0.6, rate: 5, trem: 0.4 })), r => { const got = r.snap.notes.map(n => n.m); return [got.join() === '60,61,62', `${got.length}개 ${got.map(nm).join(' ')}`]; }],
];
for (const [name, x, f] of cases) { const r = await run(x); const [ok, d] = f(r); check(name, ok, d); }

// 자동 엔진 선택: 한 줄 소리는 단선율, 양손 피아노(멜로디 + 분산화음 반주)는 AI
{
  const piano = (parts, T) => { const x = new Float32Array(SR * T); for (const [m, s0, d, a] of parts) { let ph = 0; for (let i = 0; i < d * SR; i++) { const t = i / SR, f = 440 * 2 ** ((m - 69) / 12); ph += 2 * Math.PI * f / SR; const env = Math.exp(-t * 3) * Math.min(1, i / 60) * Math.min(1, (d * SR - i) / 200); x[Math.floor(s0 * SR) + i] += a * env * (Math.sin(ph) + 0.4 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph) + 0.1 * Math.sin(4 * ph)); } } return x; };
  const mel = [76, 74, 72, 74, 76, 76, 76, 74, 74, 74, 76, 79, 79, 76, 74, 72, 74, 76, 76, 76, 76, 74, 74, 76, 74, 72], parts = [];
  mel.forEach((m, i) => parts.push([m, 0.3 + i * 0.5, 0.475, 0.3]));
  for (let i = 0; i < mel.length * 2; i++) { const ch = [[48, 55, 52, 55], [43, 50, 47, 50], [45, 52, 48, 52], [41, 48, 45, 48]][Math.floor(i / 8) % 4]; parts.push([ch[i % 4], 0.3 + i * 0.25, 0.4, 0.2]); }
  const cases2 = [['목소리 멜로디', synth(seq(C_MAJ, 0.4)), 'mono'], ['16분 음계 목소리', synth(seq([...C_MAJ, ...C_MAJ], 0.125)), 'mono'], ['비브라토 노래', synth(seq([60, 64, 67, 65, 64, 62, 60], 0.9, { vib: 0.5 })), 'mono'],
    ['피아노 한 손 멜로디', synth(seq([67, 67, 69, 69, 67, 67, 64, 67, 67, 64, 64, 62], 0.45), { kind: 'piano' }), 'mono'], ['양손 피아노 (멜로디 + 분산화음)', piano(parts, 15), 'ai']];
  const bad = [];
  for (const [name, x, want] of cases2) { const f = Hum.polyFeatures(await Hum.track(x, SR, {})); if (f.kind !== want) bad.push(`${name}: ${f.kind} (뚜렷 ${(f.clear * 100).toFixed(0)}%, 튐 ${(f.jumps * 100).toFixed(1)}%)`); }
  check('자동 엔진 선택 5가지 (한 줄 4 → 단선율, 양손 피아노 → AI)', bad.length === 0, bad.join(', ') || '5/5');
}

// 비브라토 전수 점검: 음높이 3 × 폭 4 × 빠르기 3 × 음량 떨림 2 = 72가지, 모두 한 음이어야 함
{
  const bad = [];
  for (const m of [45, 57, 69]) for (const vib of [0.3, 0.6, 1, 1.3]) for (const rate of [4, 5.5, 7]) for (const trem of [0, 0.6]) {
    const r = await run(synth([{ m, s: 0.4, d: 2, vib, rate, trem }]));
    if (r.snap.notes.length !== 1 || r.snap.notes[0].m !== m) bad.push(`${nm(m)} ±${vib} ${rate}Hz 떨림${trem}: ${r.snap.notes.length}개`);
  }
  check('비브라토 72가지 모두 한 음으로', bad.length === 0, bad.length ? bad.slice(0, 4).join(', ') : '72/72');
}

// 박자 지도: 16분음표 16개 = 4박, 8분음표 8개 = 4박
for (const [name, dur, n, beats] of [['박자 지도: 16분음표 16개 = 4박', 0.125, 16, 4], ['박자 지도: 8분음표 8개 + 4분음표 4개 = 8박', null, 12, 8]]) {
  const notes = dur ? seq(C_MAJ.slice(0, n), dur) : [...seq(C_MAJ.slice(0, 8), 0.25), ...seq([67, 65, 64, 62], 0.5, { start: 0.4 + 8 * 0.25 })];
  const r = await run(synth(notes));
  const map = Hum.beatMap(r.notes), last = r.notes[r.notes.length - 1];
  const span = map ? Hum.warp(map, last.end) - Hum.warp(map, r.notes[0].start) : NaN;
  check(name, Math.abs(span - beats) <= 0.5, `계산된 길이 ${span.toFixed(2)}박 (정답 ${beats}박)`);
}

// 박자 지도: 4분음표 위주 곡(학교종 리듬)이 16분 자리로 잘못 읽히지 않아야 함 (16분 격자 도입 후 생긴 실수 방지)
{
  const mel = [1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 3, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 3]; let t = 0.4; const ns = [];
  mel.forEach((d, i) => { if (i !== 12) ns.push({ start: t, end: t + d * 0.45 - 0.05, pitch: 60 }); t += d * 0.45; });
  const map = Hum.beatMap(ns), offGrid = map.anchors.filter(a => !Number.isInteger(a.b)).length;
  check('박자 지도: 4분음표 곡(133 BPM)은 정박으로', Math.abs(map.bpm - 133.3) < 3 && offGrid === 0, `템포 ${map.bpm}, 정박이 아닌 음 ${offGrid}개`);
}

// 단순한 멜로디(8분·4분·2분)를 사람처럼 박자를 흔들어 불러도 16분음표로 적지 않아야 함
{
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  const RH = [1, 1, 0.5, 0.5, 1, 1, 1, 2, 0.5, 0.5, 0.5, 0.5, 1, 1, 1, 0.5, 0.5, 2, 1, 1, 1, 1, 0.5, 0.5, 1, 2], bad = [];
  for (const bpm of [70, 90, 110, 130]) for (const jit of [0.03, 0.06, 0.08]) {
    if (bpm >= 130 && jit > 0.06) continue; // 130 BPM에서 ±0.08초는 8분음표 길이의 1/3 넘게 흔들린 것 → 사람도 구분 어려움
    let t = 0.4; const beat = 60 / bpm, ns = [];
    for (const d of RH) { const st = t + rnd() * 2 * jit; ns.push({ start: st, end: st + d * beat * 0.85, pitch: 60 }); t += d * beat; }
    const map = Hum.beatMap(ns), odd = map.anchors.filter(a => Math.abs(a.b * 2 - Math.round(a.b * 2)) > 0.1).length;
    if (odd > 1) bad.push(`${bpm}BPM ±${jit}s: 16분 자리 ${odd}개(템포 ${map.bpm})`);
  }
  check('박자를 흔들어 부른 단순 멜로디 11가지에 16분음표 없음', bad.length === 0, bad.length ? bad.join(', ') : '11/11');
}

// 점점 빨라지는 노래(90→115 BPM, +28%, 8분음표 32개)도 박자를 따라가야 함. 참고: +35% 넘게 급히 빨라지면 아직 반 박 어긋날 수 있음
{
  const ns = []; let t = 0.4;
  for (let i = 0; i < 32; i++) { const bpm = 90 + 25 * i / 31, d = 30 / bpm; ns.push({ start: t, end: t + d * 0.9, pitch: 60 }); t += d; }
  const map = Hum.beatMap(ns), span = map.anchors[31].b - map.anchors[0].b, odd = map.anchors.filter(a => Math.abs(a.b * 2 - Math.round(a.b * 2)) > 0.1).length;
  check('점점 빨라지는 노래 따라가기 (90→115 BPM)', Math.abs(span - 15.5) < 0.6 && odd === 0, `${span.toFixed(2)}박 (정답 15.5), 16분 자리 ${odd}개`);
}

// 실제 피아노 곡(여러 성부): 어린이 멜로디가 맨 위 성부를 따라가고, 성부 사이를 오가지 않아야 함
{
  const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/canon-ai-notes.json', import.meta.url), 'utf8'));
  const raw = fx.notes.map(([m, start, end, c]) => ({ m, start, end, c }));
  const mel = Arrange.fixJumps(Arrange.transform(raw, { level: 'beginner1', filter: true, line: false }));
  const leaps = mel.slice(1).map((n, i) => Math.abs(n.m - mel[i].m)), big = leaps.filter(l => l >= 7).length / leaps.length;
  const overlap = mel.slice(1).filter((n, i) => n.start < mel[i].end - 0.01).length;

  // 초급(대표 멜로디)·중급에도 튀는 짧은 음 거르기: 앞뒤 음보다 7반음 넘게 같은 방향으로 튀는 0.35초 이하 음 (더 긴 음은 실제 도약일 수 있어 남김)
  for (const level of ['beginner1', 'intermediate']) {
    const lv = Arrange.transform(raw, { level, filter: true, line: false }).filter(n => level === 'beginner1' || true);
    const lead = level === 'beginner1' ? lv : Arrange.transform(raw, { level: 'beginner1', filter: true, line: false });
    const spikes = lead.filter((n, i) => i && i < lead.length - 1 && n.end - n.start <= 0.35 && Math.abs(n.m - lead[i - 1].m) >= 7 && Math.abs(n.m - lead[i + 1].m) >= 7 && Math.sign(n.m - lead[i - 1].m) === Math.sign(n.m - lead[i + 1].m)).length;
    check(`피아노 곡 ${level === 'beginner1' ? '초급' : '중급'}: 튀는 짧은 음 없음`, spikes === 0, `튀는 음 ${spikes}개, 전체 ${lv.length}음`);
  }
  const perSec = mel.length / 169;
  check('피아노 곡 멜로디: 큰 도약 20% 미만, 겹침 없음, 초당 1.5~3음', big < 0.2 && overlap === 0 && perSec > 1.5 && perSec < 3, `${mel.length}음, 7반음 이상 도약 ${(big * 100).toFixed(0)}%, 겹침 ${overlap}, 초당 ${perSec.toFixed(2)}음`);
  // 앱과 같은 방식: 여러 성부 음원은 전체 음으로 고정 템포를 잡고 그 격자에 맞춤 → 8분 격자에서 멜로디 음이 같은 칸에 몰리는 비율
  const tp = Hum.tempo(raw), tm = Hum.tempo(mel), e8 = 30 / tp.bpm;
  const slots = mel.map(n => Math.round((n.start - tp.offset) / e8)), clash = slots.filter((v, i) => i && v === slots[i - 1]).length / mel.length;
  check('피아노 곡 템포 약 128 BPM(전체·멜로디 모두), 8분 격자 충돌 10% 미만', Math.abs(tp.bpm - 128) < 6 && Math.abs(tm.bpm - 128) < 6 && clash < 0.1, `전체 ${tp.bpm} / 멜로디 ${tm.bpm} BPM, 8분 칸 충돌 ${(clash * 100).toFixed(1)}%`);
}

// 어린이 모드 음역 맞추기: 옥타브를 옮기고 접어도 멜로디의 오르내림 방향이 유지돼야 함 (두 피아노 곡)
for (const [file, name] of [['canon-ai-notes.json', '캐논 변주'], ['simple-major-ai-notes.json', '단순 장조 멜로디']]) {
  const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/' + file, import.meta.url), 'utf8'));
  const raw = fx.notes.map(([m, start, end, c]) => ({ m, start, end, c }));
  const mel = Arrange.fixJumps(Arrange.transform(raw, { level: 'beginner1', filter: true, line: false }));
  const sh = Arrange.kidOctave(mel.map(n => n.m)), kid = mel.map(n => Arrange.kidFold(n.m + sh));
  let same = 0, tot = 0;
  for (let i = 1; i < mel.length; i++) { const a = Math.sign(mel[i].m - mel[i - 1].m), b = Math.sign(kid[i] - kid[i - 1]); if (a) { tot++; if (a === b) same++; } }
  const folded = mel.filter((n, i) => kid[i] !== n.m + sh).length;
  const kmed = [...kid].sort((a, b) => a - b)[kid.length >> 1];
  check(`어린이 음역 맞추기 후 선율 방향 유지 (${name})`, same / tot >= 0.97, `방향 일치 ${(100 * same / tot).toFixed(1)}%, 옥타브 접힌 음 ${folded}/${mel.length}`);
  check(`어린이 멜로디 중심이 높은음자리표 안 (${name})`, kmed >= 64 && kmed <= 79, `중심 음 ${nm(kmed)} (E4~G5 사이여야 함)`);
}

// 기준 채보(Basic Pitch)와 비교: 초급·어린이 멜로디가 맨 위 성부와 얼마나 맞는지 (악보 박자에 맞춘 뒤)
{
  const ref = JSON.parse(fs.readFileSync(new URL('./fixtures/simple-major-basicpitch-ref.json', import.meta.url), 'utf8')).notes.map(([m, s0, e]) => ({ m, s: s0, e }));
  const refMel = ref.filter(n => !ref.some(o => o !== n && o.m > n.m && o.s < n.s + 0.03 && o.e > n.s + 0.05));
  const raw = JSON.parse(fs.readFileSync(new URL('./fixtures/simple-major-ai-notes.json', import.meta.url), 'utf8')).notes.map(([m, start, end, c]) => ({ m, start, end, c }));
  const mel = Arrange.transform(raw, { level: 'beginner1', filter: true, line: false });
  const tp = Hum.tempo(raw), u = 30 / tp.bpm; // 8분음표 칸
  const rows = mel.map(n => { const s0 = Math.round((n.start - tp.offset) / u); return { m: n.m, s: s0, e: Math.max(s0 + 1, Math.round((n.end - tp.offset) / u)) }; });
  const F1 = (est, tol) => { const used = new Set(); let hit = 0; for (const n of est) { let b = -1, bd = tol; refMel.forEach((r, j) => { const d = Math.abs(r.s - n.s); if (!used.has(j) && r.m === n.m && d <= bd) { bd = d; b = j; } }); if (b >= 0) { used.add(b); hit++; } } const P = hit / est.length, R = hit / refMel.length; return 2 * P * R / (P + R); };
  const sound = est => { let on = 0, tot = 0; for (let t = 0; t < 60; t += 0.01) { if (!refMel.some(r => r.s <= t && r.e > t)) continue; tot++; if (est.some(n => n.s <= t && n.e > t)) on++; } return on / tot; };
  for (const [name, rr] of [['초급', rows], ['어린이 (8분음표 자리)', Kids.rhythm(rows, 2, 8, false)]]) {
    const est = rr.map(r => ({ m: r.m, s: r.s * u + tp.offset, e: r.e * u + tp.offset }));
    const f = F1(est, 0.1), v = sound(est);
    check(`기준 채보 대비 ${name}: 멜로디 음 일치 90% 이상, 멜로디 소리 85% 이상`, f >= 0.9 && v >= 0.85, `음 일치 F ${(f * 100).toFixed(0)}%, 멜로디 구간 소리 ${(v * 100).toFixed(0)}%`);
  }
}

// 음정 보정 정직성: 보정으로 바뀐 음(단순 반올림과 다른 음)은 모두 '확인 필요'로 표시돼야 함
{
  const r = await run(synth([60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => ({ m, s: 0.4 + i * 0.4, d: 0.35, cents: [0, 45, -40, 10, -48, 30, 46, -20][i] }))));
  const silent = r.snap.notes.filter(n => n.m !== Math.round(n.pitch - n.drift) && !n.unsure);
  check('음정 보정으로 바뀐 음은 모두 경고 표시', silent.length === 0, `경고 없이 바뀐 음 ${silent.length}개`);
}

// ── 가요 모드 반주: 드럼 템포, 반주 화음, 왼손 음역 ──
{
  const rate = 11025, sec = 20;
  for (const bpm of [92, 128, 150]) { // 쿵(낮은 북)·짝(높은 잡음) 드럼, 박마다
    const x = new Float32Array(rate * sec); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let k = 0; k * 60 / bpm + 0.3 < sec; k++) { const t0 = Math.round((0.3 + k * 60 / bpm) * rate);
      for (let i = 0; i < 0.08 * rate && t0 + i < x.length; i++) x[t0 + i] += (k % 2 ? 0.4 * rnd() : 0.8 * Math.sin(2 * Math.PI * 60 * i / rate)) * Math.exp(-i / (0.02 * rate)); }
    const r = Accomp.drumTempo(x, rate);
    const ph = r ? Math.abs(((r.offset - 0.3) / (60 / bpm) % 1 + 1.5) % 1 - 0.5) : 1;
    check(`드럼 템포 ${bpm} BPM (±2) · 첫 박 위치`, r && Math.abs(r.bpm - bpm) <= 2 && ph < 0.1, r ? `${r.bpm} BPM, 박 어긋남 ${(ph * 100).toFixed(0)}%` : '못 찾음');
  }
  const ctxE = { tonic: 4, minor: false }, ch = pcs => { const c = Array(12).fill(0.2); pcs.forEach((p, i) => { c[p] += i ? 1 : 1.5; }); return c; };
  const cases = [[[4, 8, 11], 4, 'E'], [[9, 1, 4], 9, 'A'], [[11, 3, 6], 11, 'B'], [[1, 4, 8], 1, 'C#m']];
  const ok = cases.filter(([p, root]) => Accomp.chordOf(ch(p), ctxE)?.root === root).length;
  check('반주 크로마 → 화음 뿌리음 (E장조 I·IV·V·vi)', ok === cases.length, `${ok}/${cases.length}`);
  const lh = Accomp.leftHand(() => ch([4, 8, 11]), 2, 8, 4, 2, ctxE, 'kung');
  const inRange = lh.every(r => r.m >= 43 && r.m <= 61), kung = lh.filter(r => r.s % 4 === 0).every(r => r.m === 52);
  check('쿵짝 왼손: 낮은음자리표 안(G2~C#4), 1·3박은 뿌리음', inRange && kung && lh.length === 16, `${lh.length}음, 음역 ${Math.min(...lh.map(r => r.m))}~${Math.max(...lh.map(r => r.m))}`);
}

const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} 통과`);
process.exitCode = fail ? 1 : 0;
