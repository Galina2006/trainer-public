// Вправи і правила розпізнавання.
// Кути рахуються в градусах по точках MediaPipe Pose (вид збоку).
// start: 'high' — рух починається з великого кута (присід, тяга, віджимання — лікоть прямий);
// points — які точки мають бути видно (за замовчуванням ноги; для рук — плече, лікоть, кисть).
// perSide + sideWord — «нога попереду» / «рука» / «бік»; timed — секунди для вправ на час.
//        'low'  — з малого (hip thrust: таз унизу, рух угору).

export const LM = {
  shoulder: [11, 12], hip: [23, 24], knee: [25, 26], ankle: [27, 28], ear: [7, 8], elbow: [13, 14], wrist: [15, 16],
};

export const EXERCISES = {
  goblet: {
    id: 'goblet', needs: 'гантель 10 кг', video: 'https://www.youtube.com/watch?v=nfX7IFK9UNI',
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
    id: 'rdl', needs: '2 гантелі по 8 кг', video: 'https://www.youtube.com/watch?v=aa57T45iFSE',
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
    id: 'hipthrust', needs: 'диван (лопатки на край), гантелі на таз, рушник', alt: 'floorbridge', video: 'https://www.youtube.com/watch?v=mmscrqxCl8w',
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
    id: 'split', needs: '2 гантелі по 6 кг, стілець поруч', alt: 'revlunge', video: 'https://www.youtube.com/watch?v=qW5OGJ62ZjY',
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
    id: 'abduction', needs: 'салатова резинка', video: 'https://www.youtube.com/watch?v=kYjqRczyvYg', name: 'Відведення ноги лежачи з резинкою', short: 'Відведення', tracked: false,
    focus: 'Таз складений, носок вперед, не крути стопу вгору.',
  },
  deadbug: {
    id: 'deadbug', needs: 'килимок', video: 'https://www.youtube.com/watch?v=GbSC02oU3To', name: 'Dead bug', short: 'Dead bug', tracked: false,
    focus: 'Поперек притиснутий до підлоги. Довгий видих на кожному русі.',
  },
  // ---------- B і C ----------
  trx: {
    id: 'trx', needs: 'TRX на дверях', alt: 'dbrow', video: 'https://www.youtube.com/watch?v=yCuSGoe1gjY',
    name: 'Тяга на TRX', short: 'Тяга TRX', tracked: true,
    joint: 'elbow', points: ['shoulder', 'elbow', 'wrist', 'hip'], start: 'high', enter: 140, far: 100, back: 150, maxTorso: 120,
    targetAwaySec: 1, targetHoldSec: 1,
    camera: 'Камера строго збоку, на висоті грудей. Видно від голови до пʼят і руку з ручкою.',
    focus: 'Спершу рух лопаток, потім рук. Відчуття — між лопатками і під пахвами, не в біцепсі. Тіло — дошка, сідниці стиснуті весь підхід.',
    checks(rep) {
      const out = [];
      if (rep.farAngle > 95) out.push(['depth', 'Груди до ручок, лікті далі назад']);
      if (rep.returnSec < 1) out.push(['tempo', 'Повільніше вниз, не падай']);
      return out;
    },
  },
  trxwide: {
    id: 'trxwide', needs: 'TRX на дверях', alt: 'dbrow', video: 'https://www.youtube.com/watch?v=yCuSGoe1gjY',
    name: 'Тяга на TRX широким хватом', short: 'Тяга TRX широка', tracked: true,
    joint: 'elbow', points: ['shoulder', 'elbow', 'wrist', 'hip'], start: 'high', enter: 140, far: 105, back: 150, maxTorso: 120,
    targetAwaySec: 1, targetHoldSec: 1,
    camera: 'Камера строго збоку, на висоті грудей. Видно від голови до пʼят і руку з ручкою.',
    focus: 'Лікті в сторони на рівні плечей, лопатки разом нагорі. Відчуття — задня частина плечей і між лопатками. Тіло — дошка.',
    checks(rep) {
      const out = [];
      if (rep.farAngle > 100) out.push(['depth', 'Вище, лопатки разом']);
      if (rep.returnSec < 1) out.push(['tempo', 'Повільніше вниз']);
      return out;
    },
  },
  dbrow: {
    id: 'dbrow', needs: 'стілець, гантель 4 кг', video: 'https://www.youtube.com/watch?v=OG5S3x7T8QQ',
    name: 'Тяга гантелі однією рукою з опорою', short: 'Тяга гантелі', tracked: true,
    joint: 'elbow', points: ['shoulder', 'elbow', 'wrist', 'hip'], start: 'high', enter: 140, far: 100, back: 150, maxTorso: 130,
    targetAwaySec: 1, targetHoldSec: 1, perSide: true, sideWord: 'рука',
    camera: 'Камера збоку, робоча рука ближче до камери. На іншу руку — розвернись іншим боком.',
    focus: 'Тягнеш ліктем, кисть — просто гачок. Лікоть до кишені. Відчуття — збоку спини під пахвою. Спина рівна, корпус не крутиться.',
    checks(rep) {
      const out = [];
      if (rep.farAngle > 95) out.push(['depth', 'Лікоть вище, до кишені']);
      if (rep.returnSec < 1) out.push(['tempo', 'Повільніше вниз']);
      return out;
    },
  },
  pushup: {
    id: 'pushup', needs: 'стіл або стіна', video: 'https://www.youtube.com/watch?v=GzZwCXMOuYU',
    name: 'Віджимання від столу', short: 'Віджимання', tracked: true,
    joint: 'elbow', points: ['shoulder', 'elbow', 'wrist', 'hip'], start: 'high', enter: 145, far: 110, back: 155, maxTorso: 130,
    targetAwaySec: 2, targetHoldSec: 0,
    camera: 'Камера строго збоку, на висоті столу. Видно від голови до пʼят.',
    focus: 'Тіло — одна дошка від пʼят до голови: сідниці й живіт напружені. Торкаєшся стола грудьми, а не носом. Лікті під 45° до тіла.',
    checks(rep) {
      const out = [];
      if (rep.farAngle > 100) out.push(['depth', 'Нижче, грудьми до стола']);
      if (rep.awaySec < this.targetAwaySec - 0.7) out.push(['tempo', 'Повільніше вниз, дві секунди']);
      return out;
    },
  },
  facepull: {
    id: 'facepull', needs: 'резинка + кріплення на рівні обличчя (TRX, ручка дверей)', alt: 'pullapart', video: 'https://www.youtube.com/watch?v=MJEKj5KnW88',
    name: 'Face pull з резинкою', short: 'Face pull', tracked: true,
    joint: 'elbow', points: ['shoulder', 'elbow', 'wrist', 'hip'], start: 'high', enter: 140, far: 100, back: 150,
    targetAwaySec: 1, targetHoldSec: 1,
    camera: 'Камера збоку, на висоті плечей. Видно руку від плеча до кисті.',
    focus: 'Тягни до очей, лікті високо і в сторони, наприкінці кисті назад. Відчуття — задня частина плечей і між лопатками. Шия розслаблена, плечі не до вух.',
    checks(rep) {
      const out = [];
      if (rep.holdSec < this.targetHoldSec - 0.7) out.push(['hold', 'Затримайся на секунду біля обличчя']);
      return out;
    },
  },
  press: {
    id: 'press', needs: 'стілець, гантелі по 2 кг', video: 'https://www.youtube.com/watch?v=MMjBnEBnZKM',
    name: 'Жим гантелей сидячи', short: 'Жим сидячи', tracked: true,
    joint: 'elbow', points: ['shoulder', 'elbow', 'wrist', 'hip'], start: 'low', enter: 115, far: 150, back: 110,
    targetAwaySec: 1, targetHoldSec: 0,
    camera: 'Камера збоку, на висоті плечей. Видно руку від плеча до кисті і спинку стільця.',
    focus: 'Ребра «закриті», поперек на спинці весь час. Плечі вниз від вух. Гантелі над плечима, не перед обличчям.',
    checks(rep) {
      const out = [];
      if (rep.farAngle < 155) out.push(['top', 'Вище, руки майже прямі']);
      if (rep.returnSec < 1) out.push(['tempo', 'Повільніше вниз']);
      return out;
    },
  },
  ytw: {
    id: 'ytw', needs: 'килимок', video: 'https://www.youtube.com/watch?v=QdGTI4Lshg4', name: 'Y-T-W лежачи', short: 'Y-T-W', tracked: false,
    focus: 'Відчуття — між лопатками і нижче. Висота неважлива: 2–3 см правильно краще за 10 см поперком. Лоб на рушнику, шия довга.',
  },
  sideplank: {
    id: 'sideplank', needs: 'килимок', video: 'https://www.youtube.com/watch?v=ribtncUfriU', name: 'Бокова планка з колін', short: 'Бокова планка', tracked: false,
    timed: 25, perSide: true, sideWord: 'бік',
    focus: 'Таз штовхай до стелі, тіло пряме, якщо глянути зверху. Відчуття — бік живота, а не плече. Лікоть під плечем.',
  },
  thrust1: {
    id: 'thrust1', needs: 'диван (лопатки на край), гантель', alt: 'floorbridge', video: 'https://www.youtube.com/watch?v=38xkzFdzJ20',
    name: 'Hip thrust на одній нозі з дивана', short: 'Thrust на одній нозі', tracked: true,
    joint: 'hip', start: 'low', enter: 135, far: 158, back: 128,
    targetAwaySec: 0, targetHoldSec: 2, perSide: true, sideWord: 'нога',
    camera: 'Камера збоку від дивана, низько. Робоча нога ближче до камери; на іншу ногу — розвернись.',
    focus: 'Горить сідниця робочої ноги. Таз рівний, як стіл, не завалюється. Друга нога не допомагає махом. Нагорі 2 с.',
    checks(rep) {
      const out = [];
      if (rep.farAngle < 164) out.push(['top', 'Таз вище, до прямої лінії']);
      else if (rep.farAngle > 190) out.push(['arch', 'Ребра вниз, не прогинайся']);
      if (rep.holdSec < this.targetHoldSec - 0.7) out.push(['hold', 'Затримайся нагорі дві секунди']);
      return out;
    },
  },
  sofabridge: {
    id: 'sofabridge', video: 'https://www.youtube.com/watch?v=brgT1Qq4Tk0',
    name: 'Сідничний міст, стопи на дивані', short: 'Міст, стопи на дивані', tracked: true,
    joint: 'hip', start: 'low', enter: 135, far: 156, back: 128,
    targetAwaySec: 0, targetHoldSec: 2,
    needs: 'диван (стопи на край), килимок', alt: 'floorbridge',
    camera: 'Камера збоку, низько, на висоті дивана. Видно плечі, таз і коліна.',
    focus: 'Лежиш на підлозі, стопи на краю дивана. Підкрути таз, стисни сідниці, таз вгору до лінії плечі–таз–коліна. Нагорі 2 с. Гантель — на таз, на рушник.',
    checks(rep) {
      const out = [];
      if (rep.farAngle < 158) out.push(['top', 'Таз трохи вище']);
      else if (rep.farAngle > 192) out.push(['arch', 'Ребра вниз, не прогинайся']);
      if (rep.holdSec < this.targetHoldSec - 0.8) out.push(['hold', 'Нагорі дві секунди']);
      return out;
    },
  },
  floorbridge: {
    id: 'floorbridge', video: 'https://www.youtube.com/watch?v=brgT1Qq4Tk0', name: 'Сідничний міст з підлоги', short: 'Міст з підлоги', tracked: false,
    needs: 'килимок',
    focus: 'Стопи на підлозі, підкрути таз, стисни сідниці, вгору до прямої лінії, нагорі 2 с. Гантель на таз, на рушник.',
  },
  pullapart: {
    id: 'pullapart', video: 'https://www.youtube.com/watch?v=bYsgk9SrJ48', name: 'Розведення резинки перед грудьми', short: 'Розведення резинки', tracked: false,
    needs: 'резинка (кріплення не треба)',
    focus: 'Прямі руки перед грудьми, розводиш до грудей, зводячи лопатки. Плечі вниз від вух. Пауза 1 с у кінці.',
  },
  stepup: {
    id: 'stepup', video: 'https://www.youtube.com/watch?v=vOiHvzj5XhA',
    name: 'Зашагування на опору без ваги', short: 'Зашагування', tracked: true,
    joint: 'kneeMin', start: 'low', enter: 140, far: 160, back: 136,
    targetAwaySec: 1, targetHoldSec: 0, perSide: true, sideWord: 'нога',
    camera: 'Камера збоку від степу, на висоті стегон. Видно обидві ноги і степ.',
    focus: 'Коліно робочої ноги весь час над другим-третім пальцем. Відштовхуєшся робочою ногою, а не задньою. Вниз повільно, 3 с — у цьому вся користь і захист коліна.',
    checks(rep) {
      const out = [];
      if (rep.returnSec < 1) out.push(['tempo', 'Вниз повільніше, три секунди']);
      return out;
    },
  },
  revlunge: {
    id: 'revlunge', needs: 'вільне місце позаду, стілець поруч', video: 'https://www.youtube.com/watch?v=Ry-wqegeKlE',
    name: 'Зворотний випад без ваги', short: 'Зворотний випад', tracked: true,
    joint: 'kneeMin', start: 'high', enter: 145, far: 115, back: 150,
    targetAwaySec: 3, targetHoldSec: 0, perSide: true, sideWord: 'нога',
    camera: 'Камера збоку, на висоті стегон, 2–3 м. Видно обидві стопи і місце, куди ступаєш назад.',
    focus: 'Крок назад, вага лишається на передній пʼяті. Заднє коліно вниз майже до підлоги, 3 с. Переднє коліно над серединою стопи, не всередину. Встаєш передньою ногою, задня тільки допомагає. Тримайся за стілець, якщо хитає.',
    checks(rep) {
      const out = [];
      if (rep.farAngle > 105) out.push(['depth', 'Нижче, заднє коліно до підлоги']);
      if (rep.awaySec < this.targetAwaySec - 1) out.push(['tempo', 'Повільніше вниз, три секунди']);
      return out;
    },
  },
  pallof: {
    id: 'pallof', needs: 'резинка + кріплення на рівні грудей збоку', alt: 'deadbug', video: 'https://www.youtube.com/watch?v=y1fOBVtANdM', name: 'Pallof press на колінах', short: 'Pallof press', tracked: false,
    perSide: true, sideWord: 'бік',
    focus: 'Корпус нерухомий, рухаються лише руки. Відчуття — бік живота, протилежний дверям. Сідниці стиснуті.',
  },
  birddog: {
    id: 'birddog', needs: 'килимок', video: 'https://www.youtube.com/watch?v=xEDnlOxeJH4', name: 'Bird dog', short: 'Bird dog', tracked: false,
    focus: 'Тягнись рукою і пʼяткою в протилежні сторони, як струна, а не вгору. Таз нерухомий. Пауза 2 с.',
  },
  wallangels: {
    id: 'wallangels', needs: 'вільна стіна', video: 'https://www.youtube.com/watch?v=1UU4VvklQ44', name: 'Wall angels', short: 'Wall angels', tracked: false,
    focus: 'Поперек і потилиця не відриваються від стіни. Амплітуда виросте сама.',
  },
  farmer: {
    id: 'farmer', needs: '2 гантелі по 8 кг, кілька метрів пройтись', video: 'https://www.youtube.com/watch?v=lLAw6fUccKA', name: 'Прогулянка фермера', short: 'Фермер', tracked: false,
    timed: 40,
    focus: 'Ходи так, ніби на голові книга: високо, рівно, плечі назад. Гантелі не тягнуть плечі вперед.',
  },
};

// ---------- розминка і заминка (однакові для A/B/C) ----------
// phase: 'warmup' | 'cooldown' — один підхід, без відпочинку, далі само; таймер стартує сам.
const W_ = (o) => ({ tracked: false, ...o });
Object.assign(EXERCISES, {
  w_catcow: W_({ id: 'w_catcow', phase: 'warmup', video: 'https://www.youtube.com/watch?v=1Y0YjXS9sKI', name: 'Кішка-корова', short: 'Кішка-корова',
    focus: 'Четвереньки, долоні під плечима, коліна під тазом. Вдих — живіт вниз, погляд вперед. Видих — спина горбом, підборіддя до грудей. По 3–4 с на рух.' }),
  w_book: W_({ id: 'w_book', phase: 'warmup', video: 'https://www.youtube.com/watch?v=EHZJns1bXPM', name: '«Відкрита книга»', short: 'Відкрита книга', perSide: true, sideWord: 'бік',
    focus: 'Лежачи на боці, коліна зігнуті і складені. Верхня рука дугою вгору і назад, погляд за рукою. Коліна не розходяться, крутиться тільки грудна клітка. Видих на розкритті.' }),
  w_hipflex: W_({ id: 'w_hipflex', phase: 'warmup', video: 'https://www.youtube.com/watch?v=34SlL-PPCWQ', name: 'Розтяжка передньої поверхні стегна', short: 'Розтяжка стегна', perSide: true, sideWord: 'нога', timed: 30,
    focus: 'На одному коліні (під нього рушник). Стисни сідницю, підкрути таз — і тільки тоді вперед. Поперек не прогинати.' }),
  w_pullapart: W_({ id: 'w_pullapart', phase: 'warmup', video: 'https://www.youtube.com/watch?v=bYsgk9SrJ48', name: 'Розведення резинки перед грудьми', short: 'Розведення резинки',
    focus: 'Довга синя резинка в прямих руках перед грудьми. Розведи до грудей, зводячи лопатки. Плечі вниз від вух. Видих на розведенні.' }),
  w_squat: W_({ id: 'w_squat', phase: 'warmup', video: '', name: 'Присідання без ваги з паузою', short: 'Присід без ваги',
    tracked: true, joint: 'knee', start: 'high', enter: 140, far: 118, back: 150, checks: () => [],
    camera: 'Камера збоку, на висоті стегон. Ти повністю в кадрі.',
    focus: 'Стопи трохи ширше таза, таз між пʼятами, руки вперед. Внизу 2 с, спина рівна. Праве коліно болить більше 3 з 10 — скажи.' }),
  w_bridge: W_({ id: 'w_bridge', phase: 'warmup', video: 'https://www.youtube.com/watch?v=brgT1Qq4Tk0', name: 'Сідничний міст без ваги', short: 'Міст без ваги',
    focus: 'На спині, коліна зігнуті. Підкрути таз, стисни сідниці, таз вгору до лінії плечі–таз–коліна, 1 с, вниз. Будимо сідниці.' }),
  c_hipflex: W_({ id: 'c_hipflex', phase: 'cooldown', video: 'https://www.youtube.com/watch?v=34SlL-PPCWQ', name: 'Розтяжка передньої поверхні стегна', short: 'Розтяжка стегна', perSide: true, sideWord: 'нога', timed: 40,
    focus: 'Як у розминці: сідниця стиснута, таз підкручений, потім вперед.' }),
  c_pec: W_({ id: 'c_pec', phase: 'cooldown', video: 'https://www.youtube.com/watch?v=B9uY01NoqBg', name: 'Розтяжка грудних у дверях', short: 'Розтяжка грудних', perSide: true, sideWord: 'бік', timed: 40,
    focus: 'Передпліччя на одвірок, лікоть на висоті плеча. Крок вперед, корпус не розвертай. Тягне в грудях, плече не болить.' }),
  c_child: W_({ id: 'c_child', phase: 'cooldown', video: '', name: 'Поза дитини', short: 'Поза дитини', timed: 60,
    focus: 'Сідниці на пʼяти, коліна трохи розведені, груди на стегна, руки вперед, лоб на підлогу. Дихай повільно «в спину».' }),
});
export const WARMUP = [
  { ex: 'w_catcow', weight: '—', reps: '8', targetReps: 8 },
  { ex: 'w_book', weight: '—', reps: '5/бік', targetReps: 5 },
  { ex: 'w_hipflex', weight: '—', reps: '30 с/бік', targetReps: 30 },
  { ex: 'w_pullapart', weight: 'синя довга 7 кг', reps: '15', targetReps: 15 },
  { ex: 'w_squat', weight: '—', reps: '8', targetReps: 8 },
  { ex: 'w_bridge', weight: '—', reps: '10', targetReps: 10 },
];
export const COOLDOWN = [
  { ex: 'c_hipflex', weight: '—', reps: '40 с/бік', targetReps: 40 },
  { ex: 'c_pec', weight: '—', reps: '40 с/бік', targetReps: 40 },
  { ex: 'c_child', weight: '—', reps: '60 с', targetReps: 60 },
];

// A — ПТ, B — СР, C — ПН. Підходи: Т1 — 2, Т2–Т3 — 3, Т4 — 2.
export const WORKOUTS = {
  A: {
    name: 'A — Низ + кор',
    prep: [
      'Килимок, рушник під таз', 'Диван — на нього спираєшся лопатками в hip thrust',
      'Салатова medium (широка резинка для сідниць)',
      'Розбірна 1 — 10 кг (по 4 кг млинців на бік), розбірна 2 — 8 кг (по 3 кг на бік), пара фіксованих 2 кг',
      'Після гоблета: розбірну 1 з 10 на 8 кг (зняти по 1 кг з боку) — для румунської 2×8',
      'Hip thrust, 12 кг на таз: розбірна 8 + обидві фіксовані по 2 кг (без перезбирання) або розбірну знову на 10 + одна фіксована 2',
      'Перед випадами: обидві розбірні з 8 на 6 кг (зняти по 1 кг з боку)',
    ],
    items: [
      { ex: 'goblet', weight: '10 кг', reps: '12–15', targetReps: 12 },
      { ex: 'rdl', weight: '2×8 кг', reps: '12–15', targetReps: 12 },
      { ex: 'hipthrust', weight: '12 кг на тазу (10+2)', reps: '15–20', targetReps: 15 },
      { ex: 'split', weight: '2×6 кг', reps: '12/нога', targetReps: 12 },
      { ex: 'abduction', weight: 'салатова medium', reps: '20/бік', targetReps: 20 },
      { ex: 'deadbug', weight: '—', reps: '6–8/бік', targetReps: 6 },
    ],
  },
  B: {
    name: 'B — Спина + верх + кор',
    prep: [
      'Килимок, TRX (кріплення на двері), стіл для віджимань, стілець для тяги і жиму',
      'Синя довга резинка 7 кг (Nyamba) + ручка TRX або дверей як кріплення',
      'Розбірна — 4 кг (по 1 кг млинців на бік), пара фіксованих 2 кг',
      'Перезбирати нічого не треба',
    ],
    items: [
      { ex: 'trx', weight: 'кут ~45°', reps: '8–12', targetReps: 8 },
      { ex: 'dbrow', weight: '4 кг', reps: '10–12/рука', targetReps: 10 },
      { ex: 'pushup', weight: 'стіл', reps: '6–10', targetReps: 6 },
      { ex: 'facepull', weight: 'довга синя 7 кг', reps: '12–15', targetReps: 12 },
      { ex: 'press', weight: '2×2 кг', reps: '8–12', targetReps: 8 },
      { ex: 'ytw', weight: '—', reps: '6 кожної літери', targetReps: 6 },
      { ex: 'sideplank', weight: '—', reps: '20–30 с/бік', targetReps: 25 },
    ],
  },
  C: {
    name: 'C — Все тіло + постава',
    prep: [
      'Килимок, TRX, вільна стіна, рушник під таз, стілець', 'Диван — стопи на його край у мості',
      'Синя довга резинка 7 кг — тільки для розминки, кріплення не треба',
      'Розбірна 1 — 6 кг (по 2 кг млинців на бік), розбірна 2 — 8 кг (по 3 кг на бік)',
      'Перед фермером: розбірну 1 з 6 на 8 кг (+1 кг на бік)',
    ],
    items: [
      { ex: 'sofabridge', weight: '6 кг на тазу', reps: '12–15', targetReps: 12 },   // замість thrust на одній нозі (14.12: занадто важко)
      { ex: 'trxwide', weight: 'кут ~45°', reps: '10–12', targetReps: 10 },
      { ex: 'revlunge', weight: 'без ваги', reps: '10–12/нога', targetReps: 10 },   // замість зашагування (її вибір 14.12)
      { ex: 'deadbug', weight: '—', reps: '6–8/бік', targetReps: 6 },   // замість Pallof (14.12: нема кріплення)
      { ex: 'birddog', weight: '—', reps: '6–8/бік', targetReps: 6 },
      { ex: 'wallangels', weight: '—', reps: '10', targetReps: 10 },
      { ex: 'farmer', weight: '2×8 кг', reps: '40 с', targetReps: 40 },
    ],
  },
};

// тренування за днем тижня: ПН — C, СР — B, ПТ — A; в інші дні — A
export function workoutForDay(date = new Date()) { return { 1: 'C', 3: 'B', 5: 'A' }[date.getDay()] || 'A'; }

export function defaultSets(date = new Date()) {
  // Т1 14–20.12.2026: 2; Т2–Т3: 3; Т4 04–10.01.2027: 2
  const t = date.getTime();
  const d = (s) => new Date(s).getTime();
  if (t < d('2026-12-21')) return 2;
  if (t < d('2027-01-04')) return 3;
  if (t < d('2027-01-11')) return 2;
  return 3;
}

// Заміни, коли нема реквізиту або вправа не йде: вага і повтори для заміни.
export const ALT = {
  dbrow: { weight: '4 кг', reps: '10–12/рука', targetReps: 10 },
  floorbridge: { weight: '6 кг на тазу', reps: '15', targetReps: 15 },
  pullapart: { weight: 'синя довга 7 кг', reps: '15', targetReps: 15 },
  revlunge: { weight: 'без ваги', reps: '10–12/нога', targetReps: 10 },
  deadbug: { weight: '—', reps: '6–8/бік', targetReps: 6 },
};
