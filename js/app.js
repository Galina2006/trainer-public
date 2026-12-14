import { PoseLandmarker, FilesetResolver } from '../vendor/mediapipe/vision_bundle.mjs';
import { EXERCISES, WORKOUTS, WARMUP, COOLDOWN, ALT, defaultSets, workoutForDay } from './exercises.js';
import { RepTracker, sidePoints, measures } from './tracker.js';
import { Voice, Ears, parseUtterance, norm } from './voice.js';
import { Coach, MODELS, systemPrompt } from './coach.js';

const $ = (id) => document.getElementById(id);
const voice = new Voice();
const coach = new Coach();
const wParam = (new URLSearchParams(location.search).get('w') || '').toUpperCase();
const WK = WORKOUTS[wParam] ? wParam : workoutForDay();
const W = WORKOUTS[WK];
const SESSION_KEY = WK === 'A' ? 'sasha.session' : 'sasha.session.' + WK;
const items = [...WARMUP, ...W.items, ...COOLDOWN].map(it => ({ ...it, def: EXERCISES[it.ex] }));
const setsFor = (def) => def.phase ? 1 : settings.sets;
// Перевірка перед стартом: що з реквізиту нема — вправа заміняється (вибір памʼятається)
const SWAP_KEY = 'sasha.swap.' + WK;
const swaps = JSON.parse(localStorage.getItem(SWAP_KEY) || '{}');
function swapItem(i, on) {
  const orig = { ...[...WARMUP, ...W.items, ...COOLDOWN][i] };
  const altId = EXERCISES[orig.ex].alt;
  items[i] = on && altId ? { ...orig, ex: altId, ...ALT[altId], swappedFrom: orig.ex, def: EXERCISES[altId] } : { ...orig, def: EXERCISES[orig.ex] };
}
Object.keys(swaps).forEach(i => swapItem(+i, true));
let SYSTEM = '';
function rebuildSystem() { SYSTEM = systemPrompt(items.filter(i => !i.def.phase).map(i => i.def)); }
rebuildSystem();

// ---------- стан ----------
const S = {
  idx: 0, setNo: 1, side: 'П', running: false, inSet: false, startedAt: null, elapsedMs: 0, runStart: null,
  restUntil: 0, results: items.map(() => []), log: [], notes: [], pain: [],
  weights: items.map(i => i.weight), targets: items.map(i => i.reps), cost: 0,
};
const settings = {
  get sets() { return +(localStorage.getItem('sasha.sets') || defaultSets()); },
  get rest() { return +(localStorage.getItem('sasha.rest') || 75); },
  get count() { return localStorage.getItem('sasha.count') !== '0'; },
  get perSet() { return localStorage.getItem('sasha.perSet') === '1'; },   // коментар після кожного підходу — тільки якщо увімкнула
};
let reachedTarget = false;
let tracker = null, landmarker = null, lastCue = {}, idleTimer = null;

function save() { localStorage.setItem(SESSION_KEY, JSON.stringify({ ...S, savedAt: Date.now() })); }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (s && Date.now() - s.savedAt < 6 * 3600e3 && s.results?.length === items.length) Object.assign(S, s, { running: false, inSet: false, restUntil: 0, runStart: null, elapsedMs: (s.elapsedMs || 0) + (s.runStart ? Math.max(0, s.savedAt - s.runStart) : 0) });
  } catch {}
}

// ---------- розмова / журнал ----------
function chat(cls, text) {
  const d = document.createElement('div'); d.className = cls; d.textContent = text;
  $('chat').prepend(d);
}
function logLine(t) { S.log.push(t); save(); }
async function sashaSays(text, priority = 'say') {
  if (!text) return;
  $('sayLine').textContent = text;
  if (priority !== 'cue') chat('sasha', 'Саша: ' + text);
  await voice.speak(text, priority);
}

let asking = false, queued = null;
// Поки Саша чекає відповідь — нові фрази не губляться: збираються і йдуть наступним запитом,
// а застаріла відповідь не озвучується (дія з неї виконується).
async function askSasha(text, images = []) {
  if (asking) { queued = queued ? queued + '\n' + text : text; return; }
  asking = true; $('sayLine').textContent = '…';
  let r = null;
  try {
    r = await coach.ask({ system: SYSTEM, log: S.log.join('\n'), text, images });
  } catch (e) {
    const m = e?.status === 401 ? 'Ключ не підходить. Перевір у налаштуваннях.' : e?.status === 429 ? 'Забагато запитів, спробую пізніше.'
      : /timed? ?out|abort/i.test(e?.message || e?.name || '') ? 'Саша не відповіла вчасно.' : (e?.message || String(e));
    chat('sys', 'Помилка: ' + m); $('sayLine').textContent = '';
    if (!coach.key) openSettings();
  }
  asking = false;
  if (r) {
    applyReply(r);
    if (queued) { r.say = ''; }   // вона вже сказала щось нове — відповідаємо на нове
    if (r.say) logLine('Саша: ' + r.say);
    const a = pendingAction; pendingAction = null;
    if (a && a !== 'none') runAction(a);
    if (r.say) { voice.unhush(); await sashaSays(r.say, 'reply'); }
  }
  if (queued) { const q = queued; queued = null; await askSasha(`Поки ти думала, прийшло ще (відповідай на найсвіжіше, коротко):\n${q}`); }
}
function ctxLine() {
  const it = items[S.idx];
  return `Поточна вправа: ${it.def.name}${it.def.phase ? ' (' + (it.def.phase === 'warmup' ? 'розминка' : 'заминка') + ')' : ''}, підхід ${S.setNo} з ${setsFor(it.def)}, вага ${S.weights[S.idx]}, ціль ${S.targets[S.idx]}.`;
}
function applyReply(r) {
  if (r.next_weight) { S.weights[S.idx] = r.next_weight; chat('sys', `Вага → ${r.next_weight}`); }
  if (r.next_reps) { S.targets[S.idx] = r.next_reps; chat('sys', `Повтори → ${r.next_reps}`); }
  const last = S.results[S.idx].at(-1);
  if (r.rir != null && last) last.rir = r.rir;
  if (r.set_reps != null && last && r.set_reps > 0) { last.reps = r.set_reps; chat('sys', `Повтори останнього підходу → ${r.set_reps}`); }
  if (r.pain) S.pain.push(`${items[S.idx].def.short}: ${r.pain}`);
  if (r.report_note) S.notes.push(`${items[S.idx].def.short}: ${r.report_note}`);
  render(); save();
  // дія — після того, як Саша договорить
  if (r.action && r.action !== 'none') pendingAction = r.action;
}
let pendingAction = null;
function runAction(a) {
  chat('sys', 'Дія: ' + a);
  switch (a) {
    case 'end_set': if (S.inSet) endSet('команда'); break;
    case 'next_exercise': pendingNext = false; S.inSet = false; nextExercise(); break;
    case 'extra_set': S.setNo++; S.side = 'П'; pendingNext = false; S.restUntil = 0; newTracker(); render(); break;
    case 'skip_rest': if (S.restUntil) S.restUntil = performance.now(); break;
    case 'add_rest': S.restUntil = Math.max(S.restUntil, performance.now()) + 30000; break;
    case 'finish_workout': finishWorkout(); break;
    case 'swap_exercise': {
      const i = S.idx, it = items[i];
      if (it.def.alt && !it.swappedFrom) {
        swapItem(i, true); S.weights[i] = items[i].weight; S.targets[i] = items[i].reps; rebuildSystem();
        logLine(`Заміна: ${EXERCISES[it.ex].short} → ${items[i].def.short}`); goTo(i);
      } else { logLine(`Пропущено: ${it.def.short}`); S.notes.push(`${it.def.short}: пропущено, не може робити`); pendingNext = false; S.inSet = false; nextExercise(); }
      break;
    }
    case 'prev_exercise': if (S.idx > 0) goTo(S.idx - 1); break;
    case 'continue_set': undoAdvance(); { const l = S.results[S.idx].at(-1); if (l) { continuing = l; l.continued = true; } } S.inSet = true; newTracker(); render(); break;
  }
}

// ---------- голосові команди ----------
const ears = new Ears(onHeard);
// «Саша…» — замовкає одразу, ще поки вона говорить
ears.onInterim = (t) => { if (/саш/i.test(t)) voice.hush(); };
ears.onState = (st) => {
  const el = $('micState');
  if (st === 'denied') { el.textContent = '🎙 заборонено'; el.className = 'pill'; return; }
  el.textContent = ears.running ? '🎙 слухаю' : (ears.wanted ? '🎙 …' : '🎙 вимк');
  el.className = 'pill' + (ears.running ? ' on' : '');
};
function onHeard(text) {
  const p = parseUtterance(text);
  if (p.addressed) voice.hush(); else voice.unhush();
  const talking = voice.talking();
  // відлуння можливе лише поки Саша говорить або 3 с після — тоді порівнюємо з її словами
  const echo = !p.addressed && voice.talking(3000) && voice.isEcho(text);
  const words = norm(text).split(' ').filter(Boolean);
  const hasStop = words.includes('стоп');
  if (p.cmd) {
    if (echo) { chat('sys', `почула «${text}» — схоже на відлуння, ігнорую`); return; }
    chat('me', '» ' + text);
    voice.unhush();
    runCmd(p.cmd);
    return;
  }
  if (echo) { chat('sys', `почула «${text}» — це відлуння Саші, ігнорую`); return; }
  // «стоп» у довгій фразі: Саша замовкає, підхід закінчується, а фраза йде Саші
  if (hasStop) { voice.stop(); if (S.inSet) endSet('команда'); }
  else {
    if (talking && !p.addressed && words.length < 3) { chat('sys', `почула «${text}» — коротко, поки Саша говорила, ігнорую`); return; }
    if (videoAudible() && !p.addressed) { chat('sys', `почула «${text}» — грає відео зі звуком, звертайся «Саша, …»`); return; }
    if (S.inSet && !p.addressed) { chat('sys', `почула «${text}» — під час підходу звертайся «Саша, …»`); return; }
    if (words.length < 2 && !p.addressed) { chat('sys', `почула «${text}» — незрозуміло, ігнорую`); return; }
  }
  if (talking) voice.stop();   // вона перебиває — Саша замовкає і слухає
  chat('me', 'Ти: ' + text);
  logLine('Галочка: ' + text);
  askSasha(`Вона щойно сказала: «${text}». ${ctxLine()} Відповідай їй і, якщо вона просить щось зробити, вибери action.`);
}
function runCmd(cmd) {
  switch (cmd) {
    case 'stop': {
      const wasTalking = voice.talking(); voice.stop();
      if (S.inSet || (!items[S.idx].def.tracked && !pendingNext)) endSet('команда');
      else if (!wasTalking) chat('sys', 'Підхід зараз не йде. Наступна вправа — «наступна». Вимкнути все — ⏹ Завершити.');
      break;
    }
    case 'mute': voice.stop(); break;
    case 'next': voice.stop(); if (items[S.idx].def.phase && !items[S.idx].def.timed && !S.results[S.idx].length) { S.inSet = true; endSet('команда'); } else nextExercise(); break;
    case 'side': switchSide(); break;
    case 'start': if (items[S.idx].def.timed) startTimer(); else startSet(); break;
    case 'repeat': sashaSays($('sayLine').textContent); break;
    case 'rest': sayRest(); break;
    case 'quit': quitAll(); break;
  }
}
function sayRest() {
  const left = Math.ceil((S.restUntil - performance.now()) / 1000);
  sashaSays(left > 0 ? `Відпочинок ще ${left} секунд` : 'Відпочинок закінчено, можна починати', 'say');
}

// ---------- камера і поза ----------
const video = $('video'), canvas = $('overlay'), ctx = canvas.getContext('2d');
const grabCanvas = document.createElement('canvas');
function grabFrame() {
  const w = 512, h = Math.round(512 * video.videoHeight / video.videoWidth) || 384;
  grabCanvas.width = w; grabCanvas.height = h;
  grabCanvas.getContext('2d').drawImage(video, 0, 0, w, h);
  return grabCanvas.toDataURL('image/jpeg', 0.7).split(',')[1];
}

async function initPose() {
  const fileset = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: new URL('../vendor/models/pose_landmarker_full.task', import.meta.url).href, delegate },
    runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  try { landmarker = await PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
  catch { landmarker = await PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
}

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  video.srcObject = stream; await video.play();
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
}

const BONES = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
function draw(lms) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!lms) return;
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(123,211,137,.9)';
  for (const [a, b] of BONES) {
    const p = lms[a], q = lms[b];
    if ((p.visibility ?? 1) < 0.4 || (q.visibility ?? 1) < 0.4) continue;
    ctx.beginPath(); ctx.moveTo(p.x * canvas.width, p.y * canvas.height); ctx.lineTo(q.x * canvas.width, q.y * canvas.height); ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (const i of [11, 12, 23, 24, 25, 26, 27, 28]) { const p = lms[i]; if ((p.visibility ?? 1) < 0.4) continue; ctx.beginPath(); ctx.arc(p.x * canvas.width, p.y * canvas.height, 6, 0, 7); ctx.fill(); }
}

let lockedSide = null, loopStarted = false;
// «Права нога попереду» / «Права рука» / «Правий бік»
function sideText(def, side = S.side) {
  const w = def.sideWord || 'нога попереду', r = side === 'П';
  if (w === 'бік') return r ? 'Правий бік' : 'Лівий бік';
  if (w === 'рука') return r ? 'Права рука' : 'Ліва рука';
  return (r ? 'Права ' : 'Ліва ') + w;
}
function otherSideText(def) { const w = def.sideWord || 'нога'; return w === 'бік' ? 'Інший бік' : w === 'рука' ? 'Інша рука' : 'Інша нога'; }
let lastVideoTime = -1, lowVisSince = 0, lastVisWarn = 0, visWarnedIdx = -1;
function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();
  tickRest(now);
  if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  const res = landmarker.detectForVideo(video, now);
  const lms = res.landmarks?.[0];
  draw(lms);
  const def = items[S.idx].def;
  // відпочинок не блокує рахунок: якщо вона продовжує — це продовження / новий підхід
  if (!def.tracked || !tracker) { $('visWarn').classList.add('hidden'); return; }
  if (!lms) return visibility(0, now);
  const P = sidePoints(lms, video.videoWidth, video.videoHeight, lockedSide, def.points);
  visibility(P.vis, now);
  if (P.vis < 0.4) return;            // кадр поганий — не годуємо лічильник сміттям
  lockedSide = P.side;
  const m = measures(P);
  const val = Math.round(tracker.value(m));
  $('metrics').textContent = `кут ${val}° · ${tracker.state === 'start' ? 'старт' : tracker.state === 'away' ? 'рух' : 'крайня точка'}`;
  const r = tracker.update(m, now, grabFrame);
  if (r === 'partial' && S.inSet) cue('partial', def.start === 'high' ? 'Не до кінця, глибше' : 'Не до кінця, вище');
}
function visibility(v, now) {
  const bad = v < 0.5;
  $('visWarn').classList.toggle('hidden', !bad);
  if (!bad) { lowVisSince = 0; return; }
  if (!lowVisSince) lowVisSince = now;
  // вголос — раз на вправу, або під час підходу не частіше ніж раз на 30 с
  const ok = S.inSet ? now - lastVisWarn > 30000 : visWarnedIdx !== S.idx;
  if (now - lowVisSince > 5000 && ok) { lastVisWarn = now; visWarnedIdx = S.idx; sashaSays('Не бачу тебе повністю. ' + (items[S.idx].def.camera || ''), 'cue'); }
}

// ---------- підходи ----------
function cue(kind, text) {
  const now = performance.now();
  if (lastCue[kind]) return;   // кожна підказка — раз за підхід
  void now;
  lastCue[kind] = now; sashaSays(text, 'cue');
}
function newTracker() {
  const def = items[S.idx].def;
  tracker = def.tracked ? new RepTracker(def, onRep) : null;
  lastCue = {}; lockedSide = null; reachedTarget = false;
}
function startSet() {
  if (!S.running) return;
  S.restUntil = 0;
  if (!tracker) newTracker();
  if (!S.inSet) { S.inSet = true; sashaSays(`Підхід ${S.setNo}. Поїхали`, 'say'); }
  render();
}
let provisionalTimer = null;
function onRep(rep) {
  if (!S.inSet && tracker.reps.length === 1) {
    // один рух ще не підхід (собака, поправила гантель…) — чекаємо другий повтор 10 с
    clearTimeout(provisionalTimer);
    provisionalTimer = setTimeout(() => { if (!S.inSet && tracker?.reps.length === 1) { newTracker(); chat('sys', 'Один випадковий рух — не рахую'); render(); } }, 10000);
    $('metrics').textContent = 'Бачу рух… чекаю другий повтор';
    return;
  }
  clearTimeout(provisionalTimer);
  if (!S.inSet) {
    const last = S.results[S.idx].at(-1);
    // повтори одразу після кінця підходу (≤ 40 с) — це продовження того ж підходу
    // повтори під час відпочинку, ≤ 40 с після кінця підходу — це вона дороблює той самий підхід
    if (last && last.auto && last.endedAt && (S.restUntil || pendingNext) && Date.now() - last.endedAt < 40000 && !last.continued) {
      continuing = last; last.continued = true;
      if (pendingNext || S.restUntil) undoAdvance();
    } else if (pendingNext) { pendingNext = false; S.setNo++; }   // ще один підхід після останнього
    S.inSet = true; S.restUntil = 0; render();
  }
  const def = items[S.idx].def, n = tracker.reps.length + (continuing ? continuing.reps : 0);
  // ціль — верхня межа діапазону («10–12» → 12)
  const target = Math.max(...(String(S.targets[S.idx]).match(/\d+/g) || [items[S.idx].targetReps]).map(Number));
  const doneNow = n >= target && !reachedTarget;
  if (doneNow) reachedTarget = true;
  $('repCount').textContent = n;
  $('stateLine').textContent = 'Йде підхід';
  const issues = def.checks(rep);
  rep.issues = issues.map(i => i[0]);
  // голос: номер повтору або підказка про техніку (одне за раз)
  const fresh = issues.find(i => !lastCue[i[0]]);
  if (doneNow) {
    // ціль виконана — Саша зупиняє; підхід закривається сам за 2 с
    voice.stop(); sashaSays('Досить, молодець', 'say');
    clearTimeout(idleTimer); const i0 = S.idx;
    setTimeout(() => { if (S.inSet && S.idx === i0) endSet('ціль'); }, 2000);
  }
  else if (fresh) cue(fresh[0], fresh[1]);
  else if (n === target - 3) sashaSays('Ще три', 'cue');
  else if (settings.count) voice.speak(String(n), 'cue');
  if (doneNow) return;
  $('metrics').textContent = `№${n}: кут ${rep.farAngle}°, ${def.start === 'high' ? 'вниз' : 'вгору'} ${rep.awaySec} с, пауза ${rep.holdSec} с`;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => endSet('пауза'), 40000);   // запасний варіант; основне — «готово» / «стоп»
}

async function endSet(reason) {
  clearTimeout(idleTimer);
  const it = items[S.idx], def = it.def;
  if (def.tracked && !def.phase && (!S.inSet || !tracker || !tracker.reps.length)) { if (reason === 'команда') sashaSays('Підхід ще не почався', 'cue'); return; }
  S.inSet = false;
  const reps = def.tracked && tracker ? tracker.reps : [];
  if (def.tracked) newTracker(); // щоб той самий підхід не записався двічі
  let count = reps.length ? reps.length : def.timed && timerStart ? timerElapsed() : +$('manualReps').value || 0;
  timerEnd = 0; timerStart = 0;
  let res;
  if (continuing) {   // дописуємо до попереднього підходу, а не створюємо новий
    res = continuing; res.reps += count; count = res.reps; res.endedAt = Date.now(); res.auto = reason === 'пауза';
    res.detail = (res.detail || []).concat(reps.map(({ frame, ...r }) => r));
    S.results[S.idx].pop();
    continuing = null;
  } else {
    res = { set: S.setNo, side: def.perSide ? S.side : '', reps: count, weight: S.weights[S.idx], rir: null, detail: reps.map(({ frame, ...r }) => r), endedAt: Date.now(), auto: reason === 'пауза' };
  }
  S.results[S.idx].push(res);

  const avg = (k) => reps.length ? +(reps.reduce((a, r) => a + r[k], 0) / reps.length).toFixed(1) : 0;
  const issues = {}; reps.forEach(r => r.issues?.forEach(i => { issues[i] = (issues[i] || 0) + 1; }));
  const summary = reps.length
    ? `${def.short}${res.side ? ' (' + sideText(def, res.side) + ')' : ''}, підхід ${S.setNo}/${setsFor(def)}, ${res.weight}: ${count} повторів (ціль ${S.targets[S.idx]}). ` +
      `Крайній кут по повторах: ${reps.map(r => r.farAngle).join(', ')}°. Темп ${def.start === 'high' ? 'вниз' : 'вгору'} у середньому ${avg('awaySec')} с, пауза ${avg('holdSec')} с, повернення ${avg('returnSec')} с. ` +
      `Нахил корпусу макс ${Math.max(...reps.map(r => r.torsoMax))}°. Автопідказки: ${Object.entries(issues).map(([k, v]) => k + '×' + v).join(', ') || 'нема'}.`
    : `${def.short}${res.side ? ' (' + sideText(def, res.side) + ')' : ''}, підхід ${S.setNo}/${setsFor(def)}, ${res.weight}: ${count} ${def.timed ? 'с' : 'повторів'} (без камери).`;
  logLine(summary);
  render();

  const lastOfExercise = isLastSet();
  void lastOfExercise;
  const wantComment = def.tracked && count >= 3 && settings.perSet && coach.key;
  // кадри: перший, середній, останній повтор у крайній точці + поточний кадр
  const pick = [0, Math.floor(reps.length / 2), reps.length - 1].filter((v, i, a) => a.indexOf(v) === i).map(i => reps[i]?.frame).filter(Boolean);
  pick.push(grabFrame());

  advanceSet();
  if (def.phase) return;
  const nx = pendingNext && nextItem() ? `Далі — ${nextItem().def.short}.` : '';
  if (wantComment) {
    await askSasha(`Щойно закінчився підхід. ${summary}\nНа фото: крайня точка першого, середнього і останнього повтору та кадр після підходу. Одна порада, до десяти слів, тільки якщо є реальна проблема; інакше say порожній.`, pick);
    if (nx) await sashaSays(nx, 'say');
  } else {
    await sashaSays((def.timed ? '' : `${count}. `) + (nx || 'Відпочинок.'), 'say');
  }
}

function isLastSet() {
  const def = items[S.idx].def;
  return def.perSide ? (S.setNo >= setsFor(def) && S.side === 'Л') : S.setNo >= setsFor(def);
}
function advanceSet() {
  const def = items[S.idx].def;
  advSnapshot = { setNo: S.setNo, side: S.side };
  if (def.phase) {   // розминка/заминка: без відпочинку, далі само
    if (def.perSide && S.side === 'П') {
      S.side = 'Л'; render();
      const i = S.idx;
      sashaSays(otherSideText(def), 'say').then(() => { if (def.timed && S.idx === i && S.side === 'Л' && !timerEnd && S.running) startTimer(); });
      return;
    }
    setTimeout(() => { if (S.running && !S.inSet) nextExercise(); }, 1200);
    return;
  }
  if (def.perSide && S.side === 'П') { S.side = 'Л'; newTracker(); S.restUntil = performance.now() + 20000; restAnnounced = false; render(); return; }
  if (isLastSet()) { S.restUntil = performance.now() + (settings.rest + 30) * 1000; restAnnounced = false; pendingNext = true; render(); return; }
  S.setNo++; S.side = 'П'; newTracker(); S.restUntil = performance.now() + settings.rest * 1000; restAnnounced = false; render();
}
let restAnnounced = false, pendingNext = false, warned10 = false, continuing = null, advSnapshot = null;
function undoAdvance() {
  if (advSnapshot) { S.setNo = advSnapshot.setNo; S.side = advSnapshot.side; }
  pendingNext = false; S.restUntil = 0; restAnnounced = true;
}
function elapsed() { return S.elapsedMs + (S.runStart ? Date.now() - S.runStart : 0); }
let lastClock = '';
function tickClock() {
  const sec = Math.floor(elapsed() / 1000);
  const t = `⏱ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  if (t !== lastClock) { lastClock = t; $('clock').textContent = t; if (sec % 30 === 0) save(); }
}
// ---------- таймер для вправ на час (планка, фермер) ----------
let timerEnd = 0, timerStart = 0, timerWarned = false;
function startTimer() {
  const def = items[S.idx].def; if (!def.timed || timerEnd) return;
  S.restUntil = 0; S.inSet = true; timerStart = performance.now(); timerEnd = timerStart + def.timed * 1000; timerWarned = false;
  sashaSays(`${def.timed} секунд. Поїхали`, 'say'); render();
}
function timerElapsed() { return timerStart ? Math.round((Math.min(performance.now(), timerEnd) - timerStart) / 1000) : 0; }
function tickTimer(now) {
  if (!timerEnd) return;
  const left = Math.ceil((timerEnd - now) / 1000);
  $('btnTimer').textContent = left > 0 ? `⏱ ${left} с` : '⏱ 0';
  $('stateLine').textContent = 'Тримай';
  if (left === 10 && !timerWarned && items[S.idx].def.timed > 15) { timerWarned = true; voice.speak('Ще десять', 'cue'); }
  if (left <= 0) { sashaSays('Час', 'cue'); endSet('таймер'); }
}
function tickRest(now) {
  tickClock();
  tickTimer(now);
  const el = $('restInfo');
  if (!S.restUntil) { el.textContent = ''; return; }
  const left = Math.ceil((S.restUntil - now) / 1000);
  if (left > 0) {
    el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; $('stateLine').textContent = pendingNext && nextItem() ? `Відпочинок · далі: ${nextItem().def.short}` : 'Відпочинок';
    if (left === 10 && !warned10 && !asking) { warned10 = true; voice.speak('Ще десять секунд', 'cue'); }
    return;
  }
  el.textContent = ''; S.restUntil = 0; warned10 = false; render();
  if (pendingNext) {
    if (!restAnnounced) { restAnnounced = true; sashaSays(nextItem() ? `Далі — ${nextItem().def.short}. Скажи «наступна».` : 'Це була остання вправа.', 'say'); }
    return;
  }
  if (!restAnnounced) {
    restAnnounced = true;
    const def = items[S.idx].def;
    sashaSays(def.perSide && S.side === 'Л' ? otherSideText(def) : `Підхід ${S.setNo}`, 'say');
  }
}
function switchSide() { S.side = S.side === 'П' ? 'Л' : 'П'; newTracker(); render(); sashaSays(sideText(items[S.idx].def), 'cue'); }

function nextExercise() {
  clearTimeout(idleTimer); continuing = null;
  if (S.inSet && tracker?.reps.length) { endSet('команда'); return; }
  let j = S.idx + 1;
  while (j < items.length && S.skip?.[j]) j++;
  if (j >= items.length) { finishWorkout(); return; }
  goTo(j);
}
function goTo(i) {
  const restLeft = S.restUntil > performance.now();
  S.idx = i; S.setNo = S.results[i].filter(r => !r.side || r.side === 'Л').length + 1; S.side = 'П'; S.inSet = false; pendingNext = false;
  timerEnd = 0; timerStart = 0;   // таймер попередньої вправи не переносимо
  if (!restLeft) S.restUntil = 0; restAnnounced = false; warned10 = false;
  newTracker(); render(); save();
  const it = items[i], def = it.def;
  if (def.phase) {
    const first = i === 0 || items[i - 1].def.phase !== def.phase;
    const intro = first ? (def.phase === 'warmup' ? 'Розминка, шість хвилин. ' : 'Заминка, чотири хвилини. ') : '';
    const what = def.timed ? S.targets[i].replace(/ с(?=\/|$)/, ' секунд').replace('/бік', ' на кожен бік') : S.targets[i].includes('/бік') ? S.targets[i].replace('/бік', ' разів на кожен бік') : S.targets[i] + ' разів';
    const tail = def.timed || def.tracked ? '' : ' Скажи «далі».';
    sashaSays(`${intro}${def.name}, ${what}.${tail}`, 'say').then(() => { if (def.timed && S.idx === i && !timerEnd && S.running && !S.inSet) startTimer(); });
    return;
  }
  const w = it.weight !== '—' && S.weights[i] !== 'без ваги' ? S.weights[i] + ', ' : '';
  const n = def.timed ? S.targets[i].replace(/ с(?=\/|$)/, ' секунд').replace('/бік', ' на бік') : S.targets[i].replace('/нога', ' на ногу').replace('/бік', ' на бік').replace('/рука', ' на руку');
  sashaSays(`${def.short}. ${w}${n}.${def.timed ? ' Скажи «старт».' : !def.tracked ? ' Скажи «готово».' : ''}`, 'say');
}
async function finishWorkout() {
  logLine('Тренування закінчено.');
  await sashaSays('Тренування закінчено. Молодець. Звіт справа внизу.', 'say');
  quitAll();
}

// ---------- відео «як робити» (вбудоване) ----------
// Показується, коли підходу немає (перед вправою, у відпочинку), без звуку і по колу.
// Під час підходу ховається і зупиняється, щоб не заважати камері і не вантажити процесор.
let ytApi = null, ytPlayer = null, ytId = null, ytShown = false;
function videoAudible() { try { return !!ytPlayer && ytShown && !ytPlayer.isMuted() && ytPlayer.getPlayerState() === 1; } catch { return false; } }
function ytIdOf(url) { const m = /[?&]v=([\w-]{11})|youtu\.be\/([\w-]{11})/.exec(url || ''); return m ? (m[1] || m[2]) : null; }
function loadYtApi() {
  if (ytApi) return ytApi;
  ytApi = new Promise(res => {
    if (window.YT?.Player) return res(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); res(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = () => res(null); document.head.appendChild(s);
  });
  return ytApi;
}
async function updateHowVideo(def) {
  const id = ytIdOf(def.video), box = $('howBox'), show = !!id && !S.inSet;
  box.classList.toggle('hidden', !show);
  const wasShown = ytShown; ytShown = show;
  if (!show) { if (wasShown) try { ytPlayer?.pauseVideo?.(); } catch {} return; }
  if (id === ytId) { if (!wasShown) try { ytPlayer?.playVideo?.(); } catch {} return; }
  ytId = id; $('howFail').classList.add('hidden');
  const YT = await loadYtApi();
  if (ytId !== id) return;
  if (!YT) { $('howFail').classList.remove('hidden'); return; }
  if (ytPlayer?.loadVideoById) { ytPlayer.loadVideoById(id); ytPlayer.mute(); return; }
  ytPlayer = new YT.Player('howPlayer', {
    host: 'https://www.youtube-nocookie.com', videoId: id,
    playerVars: { autoplay: 1, mute: 1, playsinline: 1, rel: 0, modestbranding: 1, controls: 1 },
    events: {
      onReady: e => { e.target.mute(); e.target.playVideo(); },
      onStateChange: e => { if (e.data === 0) e.target.playVideo(); },  // по колу
      onError: () => $('howFail').classList.remove('hidden'),            // вбудовування заборонене автором
    },
  });
}

function nextItem() { return items[S.idx + 1] || null; }

// ---------- відображення ----------
function render() {
  const it = items[S.idx], def = it.def;
  const nx = nextItem();
  $('exName').textContent = def.name;
  $('exMeta').textContent = `${S.weights[S.idx]} · ${S.targets[S.idx]}`;
  $('exVideo').href = def.video || '#'; $('exFocus').textContent = '🎯 ' + def.focus;
  // поки відпочинок після останнього підходу — вже показуємо відео наступної вправи
  const showNext = pendingNext && nx && !S.inSet;
  $('howCap').textContent = showNext ? `Наступна вправа: ${nx.def.name}${S.weights[S.idx + 1] && S.weights[S.idx + 1] !== '—' ? ' · ' + S.weights[S.idx + 1] : ''} · ${S.targets[S.idx + 1]}${nx.def.focus ? '. ' + nx.def.focus : ''}` : '';
  $('howCap').classList.toggle('hidden', !showNext);
  updateHowVideo(showNext ? nx.def : def);
  const lastRes = S.results[S.idx].at(-1);
  const live = tracker?.reps.length ?? 0;
  $('repCount').textContent = live ? live + (continuing ? continuing.reps : 0) : (lastRes && !S.inSet ? lastRes.reps : 0);
  $('repCount').style.opacity = live || S.inSet ? 1 : 0.45;
  $('setsDone').textContent = S.results[S.idx].length ? 'Зроблено: ' + S.results[S.idx].map(r => r.reps + (def.timed ? ' с' : '') + (r.side ? ' ' + r.side : '')).join(' · ') : '';
  $('stateLine').textContent = S.inSet ? 'Йде підхід' : pendingNext && nextItem() ? `Далі: ${nextItem().def.short}` : S.restUntil ? 'Відпочинок' : 'Чекаю на тебе';
  $('btnNext').textContent = nx ? `▸ ${nx.def.short}` : '▸ Завершити';
  $('repTarget').textContent = '/ ' + S.targets[S.idx];
  $('setInfo').textContent = def.phase ? (def.phase === 'warmup' ? 'Розминка' : 'Заминка') : `Підхід ${Math.min(S.setNo, settings.sets)} з ${settings.sets}`;
  $('sideInfo').textContent = def.perSide ? sideText(def) : '';
  $('btnSide').textContent = otherSideText(def);
  $('btnTimer').classList.toggle('hidden', !def.timed);
  if (def.timed && !timerEnd) $('btnTimer').textContent = `⏱ Таймер ${def.timed} с`;
  $('btnSide').classList.toggle('hidden', !def.perSide);
  $('manual').classList.toggle('hidden', def.tracked);
  $('manualReps').value = def.timed || parseInt(S.targets[S.idx]) || it.targetReps;
  $('manualLabel').textContent = def.timed ? 'Секунд' : 'Повтори';
  $('camHint').textContent = def.tracked ? '📷 ' + def.camera : 'Без камери — роби за відео з плану.';
  $('plan').innerHTML = items.map((x, i) => {
    const done = S.results[i].map(r => r.reps + (r.side ? r.side : '')).join(', ');
    const ph = x.def.phase, head = ph && (i === 0 || items[i - 1].def.phase !== ph) ? `<li class="ph">${ph === 'warmup' ? 'Розминка' : 'Заминка'}</li>` : (!ph && i > 0 && items[i - 1].def.phase ? '<li class="ph">Основна частина</li>' : '');
    return head + `<li title="${x.def.focus.replace(/"/g, '')}" class="${i === S.idx ? 'cur' : ''} ${i < S.idx && S.results[i].length ? 'done' : ''} ${x.def.phase ? 'warm' : ''} ${S.skip?.[i] ? 'skip' : ''}" data-i="${i}">${x.def.short} — ${S.weights[i]} · ${S.targets[i]}${done ? ` <span class="muted">[${done}]</span>` : ''}</li>`;
  }).join('');
  $('report').textContent = report();
}
$('plan').addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (li && S.running) goTo(+li.dataset.i); });

function report() {
  const d = new Date();
  const date = d.toLocaleDateString('uk-UA');
  const lines = [`Звіт ${WK}, ${date}`];
  const phaseDone = (ph) => { const idx = items.map((x, i) => x.def.phase === ph ? i : -1).filter(i => i >= 0); const n = idx.filter(i => S.results[i].length).length; return n === idx.length ? 'зроблено' : n ? `частково (${n} з ${idx.length})` : 'не було'; };
  lines.push(`Розминка: ${phaseDone('warmup')}`);
  items.forEach((it, i) => {
    if (it.def.phase) return;
    const r = S.results[i]; if (!r.length) return;
    const reps = r.map(x => x.reps + (x.side ? x.side : '')).join(', ');
    const rir = r.map(x => x.rir).filter(x => x != null);
    lines.push(`${it.def.short} — ${r.at(-1).weight} — ${reps} — запас ${rir.length ? rir.join('/') : '?'}`);
  });
  lines.push(`Заминка: ${phaseDone('cooldown')}`);
  lines.push(`Біль: ${S.pain.join('; ') || 'не було'}`);
  lines.push(`Що незручно/незрозуміло: ${S.notes.join('; ') || '—'}`);
  const mins = Math.round(elapsed() / 60000);
  lines.push(`Годинник: ${mins} хв (за камерою), пульс —, ккал —`);
  lines.push('RPE 1–10: —');
  lines.push(`Камера: ${coach.model}, $${coach.cost.toFixed(3)}`);
  return lines.join('\n');
}
$('btnCopy').onclick = async () => { await navigator.clipboard.writeText(report()); chat('sys', 'Звіт скопійовано'); };
$('btnDownload').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([report() + '\n\nЖурнал:\n' + S.log.join('\n')], { type: 'text/plain' }));
  a.download = `sasha-${WK}-${new Date().toISOString().slice(0, 10)}.txt`; a.click();
};
$('btnReset').onclick = () => { if (confirm('Почати нове тренування? Поточний звіт зітреться.')) { localStorage.removeItem(SESSION_KEY); location.reload(); } };

// Натиснути на 🎙 — перезапустити мікрофон (на iPad він інколи вимикається сам)
$('micState').style.cursor = 'pointer';
$('micState').onclick = () => { if (ears.supported) { ears.stop(); setTimeout(() => ears.start(), 300); chat('sys', 'Мікрофон перезапущено'); } };
coach.cost = S.cost || 0;
coach.onCost = (c) => { S.cost = c; $('cost').textContent = '$' + c.toFixed(3); save(); };
$('cost').textContent = '$' + coach.cost.toFixed(3);

// ---------- налаштування ----------
function openSettings() {
  $('setKey').value = coach.key;
  $('setModel').innerHTML = Object.entries(MODELS).map(([id, m]) => `<option value="${id}">${m.label}</option>`).join('');
  $('setModel').value = coach.model;
  const vs = speechSynthesis.getVoices().filter(v => v.lang?.toLowerCase().startsWith('uk'));
  $('setVoice').innerHTML = vs.length ? vs.map(v => `<option>${v.name}</option>`).join('') : '<option value="">(немає українського голосу — див. README)</option>';
  if (voice.voice) $('setVoice').value = voice.voice.name;
  $('setSets').value = String(settings.sets); $('setRest').value = settings.rest;
  $('setCount').checked = settings.count; $('setPerSet').checked = settings.perSet;
  $('testResult').textContent = '';
  $('settings').showModal();
}
function storeSettings() {
  const k = $('setKey').value.trim();
  if (k) localStorage.setItem('sasha.key', k);
  localStorage.setItem('sasha.model', $('setModel').value);
  if ($('setVoice').value) voice.setVoice($('setVoice').value);
  localStorage.setItem('sasha.sets', $('setSets').value);
  localStorage.setItem('sasha.rest', $('setRest').value);
  localStorage.setItem('sasha.count', $('setCount').checked ? '1' : '0');
  localStorage.setItem('sasha.perSet', $('setPerSet').checked ? '1' : '0');
  render();
}
$('btnSettings').onclick = openSettings;
$('settings').addEventListener('close', storeSettings);
$('btnTest').onclick = async () => {
  storeSettings(); $('testResult').textContent = 'Перевіряю…';
  try { const t = await coach.test(); $('testResult').textContent = '✅ ' + t; voice.speak(t); }
  catch (e) { $('testResult').textContent = '❌ ' + (e?.status === 401 ? 'ключ не підходить' : e?.message || e); }
};
$('btnForget').onclick = () => { localStorage.removeItem('sasha.key'); $('setKey').value = ''; $('testResult').textContent = 'Ключ видалено з браузера.'; };

// ---------- кнопки ----------
function quitAll() {
  if (S.runStart) { S.elapsedMs += Date.now() - S.runStart; S.runStart = null; }
  S.running = false; S.inSet = false; S.restUntil = 0; pendingNext = false; clearTimeout(idleTimer);
  voice.stop(); ears.stop();
  try { video.srcObject?.getTracks().forEach(t => t.stop()); } catch {}
  video.srcObject = null; landmarker = null; ctx.clearRect(0, 0, canvas.width, canvas.height);
  $('startCover').classList.remove('hidden'); $('btnBegin').disabled = false; $('btnBegin').textContent = `▶ Продовжити тренування ${WK}`;
  $('beginHint').textContent = 'Камера, мікрофон і голос вимкнені. Звіт — справа внизу.';
  ears.onState?.(); save(); render();
}
$('btnQuit').onclick = quitAll;
$('btnStart').onclick = startSet;
$('btnStop').onclick = () => runCmd('stop');
$('btnNext').onclick = nextExercise;
$('btnSide').onclick = switchSide;
$('btnTimer').onclick = startTimer;
$('btnManualDone').onclick = () => { S.inSet = true; endSet('команда'); };
$('askForm').onsubmit = (e) => { e.preventDefault(); const t = $('askInput').value.trim(); if (!t) return; $('askInput').value = ''; chat('me', 'Ти: ' + t); logLine('Галочка: ' + t); askSasha(`Вона написала: «${t}». ${ctxLine()} Відповідай їй.`); };

$('btnBegin').onclick = async () => {
  // iPad/Safari: голос і мікрофон дозволяються тільки в момент натискання — вмикаємо одразу, до будь-якого очікування
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch {}
  if (ears.supported) ears.start();
  $('btnBegin').disabled = true; $('beginHint').textContent = 'Вмикаю камеру і завантажую модель пози…';
  try {
    await Promise.all([startCamera(), initPose()]);
  } catch (e) {
    $('beginHint').textContent = 'Не вдалося: ' + (e?.name === 'NotAllowedError' ? 'немає доступу до камери (System Settings → Privacy → Camera → Chrome)' : e?.message || e);
    $('btnBegin').disabled = false; return;
  }
  $('startCover').classList.add('hidden');
  S.running = true; S.startedAt = S.startedAt || Date.now(); S.runStart = Date.now();
  if (!ears.supported) chat('sys', 'Розпізнавання мови недоступне в цьому браузері — користуйся кнопками.');
  if (!loopStarted) { loopStarted = true; loop(); }
  if (!coach.key) chat('sys', 'Ключа API ще немає — коментарів Саші не буде, рахунок і підказки працюють. ⚙ → ключ.');
  goTo(S.idx);
};

document.title = `Саша — тренування ${WK}`;
$('btnBegin').textContent = `▶ Почати тренування ${WK}`;
$('wpick').innerHTML = Object.entries(WORKOUTS).map(([k, w]) => `<a href="?w=${k}${location.search.includes('debug') ? '&debug' : ''}" class="${k === WK ? 'on' : ''}">${w.name}</a>`).join('');
const prepHtml = (W.prep || []).map(t => `<li>${t}</li>`).join('');
$('prep').innerHTML = prepHtml ? `<b>Підготуй до старту</b><ul>${prepHtml}</ul>` : '';
$('prepList').innerHTML = prepHtml;
function renderCheck() {
  const base = [...WARMUP, ...W.items, ...COOLDOWN];
  $('check').innerHTML = '<b>Перевір: усе можеш зробити?</b> <span class="muted">Зніми галочку — вправу заміню.</span><ul>' + base.map((b, i) => {
    const d = EXERCISES[b.ex]; if (d.phase) return '';
    const alt = d.alt ? EXERCISES[d.alt] : null, off = !!swaps[i];
    return `<li><label><input type="checkbox" data-ci="${i}" ${off ? '' : 'checked'}> <b>${d.short}</b> — ${d.needs || ''}</label>` +
      (off ? (alt ? ` <span class="swap">→ ${alt.short}</span>` : ` <span class="swap">→ пропустимо</span>`) : '') + '</li>';
  }).join('') + '</ul>';
}
$('check').addEventListener('change', (e) => {
  const i = +e.target.dataset.ci; if (Number.isNaN(i)) return;
  if (e.target.checked) delete swaps[i]; else swaps[i] = true;
  localStorage.setItem(SWAP_KEY, JSON.stringify(swaps));
  const d = EXERCISES[[...WARMUP, ...W.items, ...COOLDOWN][i].ex];
  swapItem(i, !!swaps[i]);
  if (!S.log.length) { S.weights[i] = items[i].weight; S.targets[i] = items[i].reps; }
  if (!d.alt && swaps[i]) S.skip = { ...(S.skip || {}), [i]: true }; else if (S.skip) delete S.skip[i];
  rebuildSystem(); renderCheck(); render(); save();
});
renderCheck();
load();
newTracker();
render();
$('beginHint').textContent = S.log.length ? 'Знайдено незакінчене тренування — продовжимо з того ж місця.' : '';

// Для автотестів: ?debug у адресі
if (location.search.includes('debug')) {
  window.__dbg = {
    S, endSet, runCmd, runAction, voice, ears, coach, onHeard, items, tickRestNow: () => { S.restUntil = performance.now() - 1; },
    rep: (r = { farAngle: 85, awaySec: 3, holdSec: 2, returnSec: 1, torsoMax: 20, kneeAtFar: 85 }) => { if (!tracker) newTracker(); tracker.reps.push({ ...r }); onRep(tracker.reps.at(-1)); },
    state: () => ({ idx: S.idx, setNo: S.setNo, inSet: S.inSet, pendingNext, results: S.results[S.idx].map(r => r.reps), count: $('repCount').textContent, line: $('stateLine').textContent, done: $('setsDone').textContent }),
  };
}
