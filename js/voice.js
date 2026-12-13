// Голос Саші (speechSynthesis) і слух (Web Speech API, Chrome).

export class Voice {
  constructor() {
    this.voice = null; this.rate = 1.05; this.onStart = null; this.onEnd = null; this.busy = false;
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
    if (priority === 'cue' && (speechSynthesis.speaking || this.busy)) return Promise.resolve();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'uk-UA'; if (this.voice) u.voice = this.voice; u.rate = this.rate;
      u.onstart = () => { this.busy = true; this.onStart?.(); };
      const done = () => { this.busy = false; if (!speechSynthesis.pending) this.onEnd?.(); resolve(); };
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
    });
  }
  stop() { speechSynthesis.cancel(); this.busy = false; }
}

export class Ears {
  constructor(onText) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.supported = !!SR; this.onText = onText; this.wanted = false; this.paused = false; this.onState = null;
    if (!SR) return;
    const r = new SR();
    r.lang = 'uk-UA'; r.continuous = true; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) {
          const t = e.results[i][0].transcript.trim();
          if (t && !this.paused) this.onText(t);
        }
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

// Розбір фраз. Команди — короткі слова; решта йде Саші.
const CMD = [
  [/^(старт|поїхали|почали|почнемо|го)\b/, 'start'],
  [/^(стоп|все|всьо|готово|закінчила|кінець)\b/, 'stop'],
  [/^(наступна|далі|наступна вправа)\b/, 'next'],
  [/^(інша нога|друга нога|змінюю ногу|зміна ноги)\b/, 'side'],
  [/^(пауза|тихо|замовкни)\b/, 'mute'],
  [/^(повтори|ще раз)\b/, 'repeat'],
  [/^(відпочинок|скільки відпочивати)\b/, 'rest'],
];
export function parseUtterance(text) {
  let t = text.toLowerCase().replace(/[.,!?]/g, '').trim();
  const addressed = /^(саша|сашо|сашко)\b/.test(t);
  if (addressed) t = t.replace(/^(саша|сашо|сашко)\s*/, '');
  for (const [re, cmd] of CMD) if (re.test(t) && t.split(' ').length <= 3) return { cmd, addressed };
  return { text: addressed ? t : text, addressed };
}
