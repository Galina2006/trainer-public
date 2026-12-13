// Вправи і правила розпізнавання.
// Кути рахуються в градусах по точках MediaPipe Pose (вид збоку).
// start: 'high' — рух починається з великого кута (присід, тяга);
//        'low'  — з малого (hip thrust: таз унизу, рух угору).

export const LM = {
  shoulder: [11, 12], hip: [23, 24], knee: [25, 26], ankle: [27, 28], ear: [7, 8],
};

export const EXERCISES = {
  goblet: {
    id: 'goblet', video: 'https://www.youtube.com/watch?v=nfX7IFK9UNI',
    name: 'Присід з гантеллю біля грудей',
    short: 'Гоблет-присід',
    tracked: true,
    joint: 'knee',            // кут стегно–коліно–гомілка
    start: 'high',
    enter: 140,               // нижче цього — почався рух вниз
    far: 115,                 // нижче цього — дійшла до низу
    back: 148,                // вище цього — повтор завершено (від втоми ноги не випрямляються до кінця)
    targetAwaySec: 3,         // 3 с вниз
    targetHoldSec: 2,         // 2 с пауза внизу
    camera: 'Камера збоку, на висоті стегон, 2–3 м. Ти повністю в кадрі.',
    focus: 'Тиск у всю стопу, пʼятки не відриваються. Гантель весь час торкається грудини. Внизу груди дивляться на стіну, а не в підлогу. Таз назад і вниз між пʼятами, коліна за носками. До паралелі стегна з підлогою.',
    checks(rep) {
      const out = [];
      if (rep.farAngle > 105) out.push(['depth', 'Глибше, стегно до паралелі']);
      if (rep.awaySec < this.targetAwaySec - 1) out.push(['tempo', 'Повільніше вниз, три секунди']);
      else if (rep.holdSec < this.targetHoldSec - 0.7) out.push(['hold', 'Пауза внизу дві секунди']);
      if (rep.torsoMax > 50) out.push(['torso', 'Груди вище, дивись на стіну']);
      return out;
    },
  },
  rdl: {
    id: 'rdl', video: 'https://www.youtube.com/watch?v=aa57T45iFSE',
    name: 'Румунська тяга з гантелями',
    short: 'Румунська тяга',
    tracked: true,
    joint: 'hip',             // кут плече–таз–коліно
    start: 'high',
    enter: 150,
    far: 125,
    back: 155,
    targetAwaySec: 2,
    targetHoldSec: 0,
    camera: 'Камера строго збоку, на висоті стегон. Видно від голови до стоп.',
    focus: 'Думай «таз назад», а не «гантелі вниз». Спина рівна, шия продовжує спину. Коліна мʼякі, не присідати. Тягне задня поверхня стегна, поперек нічого не відчуває. Нагорі не відхилятися назад.',
    checks(rep) {
      const out = [];
      if (rep.kneeAtFar < 135) out.push(['knees', 'Не присідай, таз назад']);
      if (rep.awaySec < this.targetAwaySec - 0.7) out.push(['tempo', 'Повільніше вниз']);
      if (rep.farAngle > 125) out.push(['depth', 'Таз далі назад, глибше']);
      return out;
    },
  },
  hipthrust: {
    id: 'hipthrust', video: 'https://www.youtube.com/watch?v=mmscrqxCl8w',
    name: 'Hip thrust з дивана',
    short: 'Hip thrust',
    tracked: true,
    joint: 'hip',             // кут плече–таз–коліно
    start: 'low',
    enter: 135,               // вище цього — пішла вгору
    far: 158,                 // вище цього — нагорі
    back: 128,                // нижче цього — повтор завершено
    targetAwaySec: 0,
    targetHoldSec: 2,         // 2 с нагорі
    camera: 'Камера збоку від дивана, низько — на рівні сидіння. Видно плечі, таз і коліна.',
    focus: 'Горить сідниця, а не поперек і не задня поверхня стегна. Нагорі плечі–таз–коліна в одну лінію, стиснути сідниці 2 с. Підборіддя до грудей, ребра вниз, таз підкручений. Гомілки нагорі вертикальні.',
    checks(rep) {
      const out = [];
      if (rep.farAngle < 166) out.push(['top', 'Таз вище, до прямої лінії']);
      else if (rep.farAngle > 190) out.push(['arch', 'Ребра вниз, не прогинайся']);
      if (rep.holdSec < this.targetHoldSec - 0.7) out.push(['hold', 'Затримайся нагорі дві секунди']);
      return out;
    },
  },
  split: {
    id: 'split', video: 'https://www.youtube.com/watch?v=qW5OGJ62ZjY',
    name: 'Статичний випад (split squat)',
    short: 'Статичний випад',
    tracked: true,
    joint: 'kneeMin',         // менший з двох кутів колін
    start: 'high',
    enter: 145,
    far: 115,
    back: 150,
    targetAwaySec: 2,
    targetHoldSec: 0,
    perSide: true,
    camera: 'Камера збоку, на висоті стегон. Видно обидві стопи.',
    focus: 'Ноги на місці, рух як ліфт. Вага на передній пʼяті, задня нога лише підпорка. Заднє коліно вертикально вниз майже до підлоги. Переднє коліно над серединою стопи, не всередину.',
    checks(rep) {
      const out = [];
      if (rep.farAngle > 105) out.push(['depth', 'Нижче, заднє коліно до підлоги']);
      if (rep.awaySec < this.targetAwaySec - 0.7) out.push(['tempo', 'Повільніше вниз']);
      return out;
    },
  },
  abduction: {
    id: 'abduction', video: 'https://www.youtube.com/watch?v=kYjqRczyvYg', name: 'Відведення ноги лежачи з резинкою', short: 'Відведення', tracked: false,
    focus: 'Таз складений, носок вперед, не крути стопу вгору.',
  },
  deadbug: {
    id: 'deadbug', video: 'https://www.youtube.com/watch?v=GbSC02oU3To', name: 'Dead bug', short: 'Dead bug', tracked: false,
    focus: 'Поперек притиснутий до підлоги. Довгий видих на кожному русі.',
  },
};

// Тренування A (ПТ). Підходи: Т1 — 2, Т2–Т3 — 3, Т4 — 2.
export const WORKOUTS = {
  A: {
    name: 'A — Низ + кор',
    items: [
      { ex: 'goblet', weight: '10 кг', reps: '12–15', targetReps: 12 },
      { ex: 'rdl', weight: '2×8 кг', reps: '12–15', targetReps: 12 },
      { ex: 'hipthrust', weight: '12 кг на тазу (10+2)', reps: '15–20', targetReps: 15 },
      { ex: 'split', weight: '2×6 кг', reps: '12/нога', targetReps: 12 },
      { ex: 'abduction', weight: 'салатова medium', reps: '20/бік', targetReps: 20 },
      { ex: 'deadbug', weight: '—', reps: '6–8/бік', targetReps: 6 },
    ],
  },
};

export function defaultSets(date = new Date()) {
  // Т1 14–20.12.2026: 2; Т2–Т3: 3; Т4 04–10.01.2027: 2
  const t = date.getTime();
  const d = (s) => new Date(s).getTime();
  if (t < d('2026-12-21')) return 2;
  if (t < d('2027-01-04')) return 3;
  if (t < d('2027-01-11')) return 2;
  return 3;
}
