// Голос Саші (speechSynthesis) і слух (Web Speech API, Chrome).

export class Voice {
  constructor() {
    this.voice = null; this.rate = 1.05; this.onStart = null; this.onEnd = null; this.busy = false;
    this.recent = []; this.lastEnd = 0; this.hushUntil = 0; // що Саша казала нещодавно — щоб відсіяти відлуння
    const pick = () => {
      const vs = speechSynthesis.getVoices();
      const saved = localStorage.getItem('sasha.voice');
      this.voices = vs.filter(v => v.lang?.toLowerCase().startsWith('uk'));
      this.voice = vs.find(v => v.name === saved) || this.voices[0] || null;
    };
    pick(); speechSynthesis.onvoiceschanged = pick;
  }
  setVoice(name) { localStorage.setItem('sasha.voice', name); this.voice = speechSynthesis.getVoices().find(v => v.name === name) || this.voice; }
  // priority: 'cue' — коротка підказка, пропускається, якщо Саша вже говорить;
  //           'say' — важливе, стає в чергу.
  speak(text, priority = 'say') {
    if (!text) return Promise.resolve();
    // вона звернулась «Саша…» — мовчимо, поки не договорить (крім відповіді їй)
    if (this.hushUntil > performance.now() && priority !== 'reply') return Promise.resolve();
    if (priority === 'cue' && (speechSynthesis.speaking || this.busy)) return Promise.resolve();
    const now = performance.now();
    this.recent = this.recent.filter(r => now - r.t < 60000); this.recent.push({ text, t: now });
    this.busy = true;
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'uk-UA'; if (this.voice) u.voice = this.voice; u.rate = this.rate;
      u.onstart = () => { this.busy = true; this.onStart?.(); };
      const done = () => { this.lastEnd = performance.now(); if (!speechSynthesis.pending) { this.busy = false; this.onEnd?.(); } resolve(); };
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
    });
  }
  stop() { speechSynthesis.cancel(); this.busy = false; this.lastEnd = performance.now(); }
  // замовкнути і не говорити, поки вона говорить (макс. 8 с)
  hush() { this.stop(); this.hushUntil = performance.now() + 8000; }
  unhush() { this.hushUntil = 0; }
  // Чи говорить Саша зараз або щойно (1,5 с хвіст відлуння)
  talking(tailMs = 1500) { return this.busy || speechSynthesis.speaking || performance.now() - this.lastEnd < tailMs; }
  // Чи схожа фраза на те, що Саша сказала за останні 60 с
  isEcho(text) {
    const words = norm(text).split(' ').filter(w => w.length > 2);
    if (!words.length) return false;
    return this.recent.some(r => {
      const said = new Set(norm(r.text).split(' '));
      const hit = words.filter(w => said.has(w) || [...said].some(x => x.length > 3 && (x.startsWith(w.slice(0, 4)) && w.startsWith(x.slice(0, 4))))).length;
      return hit >= 2 ? hit / words.length >= 0.6 : (words.length === 1 && hit === 1);
    });
  }
}

export class Ears {
  constructor(onText) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.supported = !!SR; this.onText = onText; this.wanted = false; this.paused = false; this.onState = null;
    if (!SR) return;
    const r = new SR();
    r.lang = 'uk-UA'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.trim();
        if (!t || this.paused) continue;
        if (e.results[i].isFinal) this.onText(t); else this.onInterim?.(t);
      }
    };
    r.onend = () => { this.running = false; this.onState?.(); if (this.wanted && !this.paused) setTimeout(() => this._start(), 250); };
    r.onerror = (e) => { if (e.error === 'not-allowed') { this.wanted = false; this.onState?.('denied'); } };
    this.r = r;
  }
  _start() { if (!this.r || this.running) return; try { this.r.start(); this.running = true; this.onState?.(); } catch { /* вже запущено */ } }
  start() { this.wanted = true; this.paused = false; this._start(); }
  stop() { this.wanted = false; try { this.r?.stop(); } catch {} }
  // Поки Саша говорить — не слухаємо, щоб не чути себе з динаміка.
  pause() { this.paused = true; try { this.r?.abort(); } catch {} }
  resume() { if (!this.wanted) return; this.paused = false; setTimeout(() => this._start(), 300); }
}

export function norm(t) {
  return t.toLowerCase().replace(/[’'`ʼ]/g, '').replace(/[^a-zа-яіїєґё0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Розбір фраз. Команди — короткі фрази (до 4 слів); решта йде Саші.
// Увага: \b у JS не працює з кирилицею, тому межі слів — через пробіли.
const CMD = [
  ['quit', ['заверши тренування', 'завершити тренування', 'кінець тренування', 'закінчуємо тренування', 'вимкнись', 'вимкни камеру', 'завершуй']],
  ['stop', ['стоп', 'стоп стоп', 'все', 'всьо', 'готово', 'закінчила', 'кінець', 'досить', 'зупинись', 'зупинися', 'stop']],
  ['mute', ['пауза', 'тихо', 'замовкни', 'помовчи', 'тихіше']],
  ['next', ['наступна', 'наступна вправа', 'далі', 'наступну', 'давай наступну', 'наступна давай']],
  ['side', ['інша нога', 'друга нога', 'змінюю ногу', 'зміна ноги', 'інша рука', 'друга рука', 'інший бік', 'другий бік', 'інша', 'друга']],
  ['start', ['старт', 'поїхали', 'почали', 'почнемо', 'починаю', 'го']],
  ['repeat', ['повтори', 'ще раз скажи', 'не почула']],
  ['rest', ['відпочинок', 'скільки відпочивати', 'скільки відпочинку']],
];
const EXACT = new Set(['все', 'всьо', 'далі', 'інша', 'друга', 'го', 'досить', 'кінець', 'тихо', 'повтори', 'почали', 'відпочинок']);
const NAMES = ['саша', 'сашо', 'сашко', 'саш', 'сашка', 'сашу'];
export function parseUtterance(text) {
  let words = norm(text).split(' ').filter(Boolean);
  const addressed = words.some(w => NAMES.includes(w));
  words = words.filter(w => !NAMES.includes(w));
  const t = words.join(' ');
  if (words.length && words.length <= 4) {
    for (const [cmd, phrases] of CMD) {
      // багатозначні слова («все», «далі», «інша», «го») — тільки як уся фраза;
      // однозначні («стоп», «пауза», «наступна») — будь-де в короткій фразі
      if (phrases.some(ph => t === ph || (!EXACT.has(ph) && (` ${t} `).includes(` ${ph} `)))) return { cmd, addressed };
    }
  }
  return { text: addressed ? t : text, addressed };
}
