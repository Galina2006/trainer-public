// Підрахунок повторів, темп, пауза, ключові кадри.
import { LM } from './exercises.js';

function pt(lms, i, w, h) { const p = lms[i]; return { x: p.x * w, y: p.y * h, v: p.visibility ?? 1 }; }
function angle(a, b, c) {
  const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
  const dot = v1.x * v2.x + v1.y * v2.y;
  const m = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1;
  return Math.acos(Math.max(-1, Math.min(1, dot / m))) * 180 / Math.PI;
}

// Точки на видимому боці тіла.
// prefSide — бік, обраний раніше: міняємо, лише якщо інший помітно краще (інакше кути «стрибають»).
export function sidePoints(lms, w, h, prefSide = null, keys = ['shoulder', 'hip', 'knee', 'ankle']) {
  const score = (s) => keys.reduce((a, k) => a + (lms[LM[k][s]].visibility ?? 0), 0);
  const minVis = (s) => Math.min(...keys.map(k => lms[LM[k][s]].visibility ?? 0));
  let s = score(0) >= score(1) ? 0 : 1;
  if (prefSide != null && score(prefSide) + 0.6 >= score(1 - prefSide)) s = prefSide;
  const g = (k, side = s) => pt(lms, LM[k][side], w, h);
  return {
    side: s,
    vis: minVis(s),
    shoulder: g('shoulder'), hip: g('hip'), knee: g('knee'), ankle: g('ankle'),
    kneeOther: g('knee', 1 - s), hipOther: g('hip', 1 - s), ankleOther: g('ankle', 1 - s),
    elbow: g('elbow'), wrist: g('wrist'),
  };
}

export function measures(P) {
  const knee = angle(P.hip, P.knee, P.ankle);
  const kneeO = angle(P.hipOther, P.kneeOther, P.ankleOther);
  const hip = angle(P.shoulder, P.hip, P.knee);
  // нахил корпусу від вертикалі (0 = прямо)
  const torso = Math.abs(Math.atan2(P.shoulder.x - P.hip.x, P.hip.y - P.shoulder.y) * 180 / Math.PI);
  // «пряма лінія» плече–таз–коліно для hip thrust: >180 = прогин (таз вище лінії)
  let hipSigned = hip;
  const dx = P.knee.x - P.shoulder.x;
  if (Math.abs(dx) > 1) {
    const yLine = P.shoulder.y + (P.knee.y - P.shoulder.y) * (P.hip.x - P.shoulder.x) / dx;
    if (P.hip.y < yLine) hipSigned = 360 - hip; // таз вище лінії плече–коліно = прогин
  }
  const elbow = angle(P.shoulder, P.elbow, P.wrist);   // 180 = рука пряма
  return { knee, kneeMin: Math.min(knee, kneeO), hip, hipSigned, torso, elbow };
}

export class RepTracker {
  constructor(ex, onRep) {
    this.ex = ex; this.onRep = onRep;
    this.state = 'start'; this.reps = []; this.smooth = null;
    this.cur = null; this.lastStartT = 0;
  }
  value(m) {
    const j = this.ex.joint;
    if (j === 'hip' && this.ex.start === 'low') return m.hipSigned;
    return m[j];
  }
  // повертає true — зараховано повтор, 'partial' — неповна амплітуда
  update(m, t, grabFrame) {
    const raw = this.value(m);
    this.smooth = this.smooth == null ? raw : this.smooth * 0.6 + raw * 0.4;
    const v = this.smooth, ex = this.ex, hi = ex.start === 'high';
    const past = (x, th) => hi ? x < th : x > th;     // далі від старту, ніж поріг
    const before = (x, th) => hi ? x > th : x < th;   // ближче до старту
    if (this.state === 'start') {
      // старт руху = останній момент біля «верхньої» точки (у межах 8° від неї)
      if (this.topV == null || (hi ? v > this.topV : v < this.topV)) this.topV = v;
      if (Math.abs(v - this.topV) <= 8) this.lastStartT = t;
      if (past(v, ex.enter)) {
        this.state = 'away';
        this.cur = { t0: this.lastStartT || t, samples: [], farAngle: v, torsoMax: m.torso, kneeAtFar: m.knee, frame: null, frameAngle: null };
      } else return false;
    }
    const c = this.cur;
    c.samples.push([t, v]);
    c.torsoMax = Math.max(c.torsoMax, m.torso);
    if (hi ? v < c.farAngle : v > c.farAngle) {
      c.farAngle = v; c.kneeAtFar = m.knee;
      // кадр у крайній точці; оновлюємо, лише якщо глибше ще на 5°
      if (past(v, ex.far) && (c.frameAngle == null || Math.abs(v - c.frameAngle) >= 5)) {
        c.frame = grabFrame?.() ?? c.frame; c.frameAngle = v;
      }
    }
    if (this.state === 'away' && past(v, ex.far)) this.state = 'far';
    if (this.state === 'far' && before(v, ex.back)) return this.finish(t);
    if (this.state === 'away' && before(v, ex.enter)) {
      // повернулась, не дійшовши до низу/верху. «Неповний» — лише якщо це був справжній рух
      // (≥ 0,7 с і пройшла хоча б половину шляху), а не тремтіння кута біля порогу.
      const real = t - c.t0 > 700 && Math.abs(c.farAngle - ex.enter) >= Math.abs(ex.far - ex.enter) / 2;
      this.state = 'start'; this.cur = null; this.lastStartT = t; this.topV = null;
      return real ? 'partial' : false;
    }
    return false;
  }
  finish(t) {
    const c = this.cur, far = c.farAngle;
    // «біля крайньої точки» = у межах 8°
    const near = c.samples.filter(([, v]) => Math.abs(v - far) <= 8);
    const tReach = near.length ? near[0][0] : t;
    const tLeave = near.length ? near[near.length - 1][0] : t;
    const rep = {
      n: this.reps.length + 1,
      farAngle: Math.round(far),
      awaySec: +((tReach - c.t0) / 1000).toFixed(1),
      holdSec: +((tLeave - tReach) / 1000).toFixed(1),
      returnSec: +((t - tLeave) / 1000).toFixed(1),
      torsoMax: Math.round(c.torsoMax),
      kneeAtFar: Math.round(c.kneeAtFar),
      frame: c.frame,
    };
    this.state = 'start'; this.cur = null; this.lastStartT = t; this.topV = null;
    // відсіюємо «повтори» зі сміттєвих кадрів: занадто швидкі або з неможливими кутами
    const tooFast = rep.awaySec + rep.holdSec + rep.returnSec < 0.9;
    const weird = this.ex.start === 'high' ? (rep.farAngle < 40 || rep.torsoMax > (this.ex.maxTorso ?? 100)) : rep.farAngle > 215;
    if (tooFast || weird) { this.junk = (this.junk || 0) + 1; return 'junk'; }
    this.reps.push(rep);
    this.onRep?.(rep);
    return true;
  }
}
