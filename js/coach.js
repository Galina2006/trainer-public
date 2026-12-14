// Розмова з Сашею через Claude API (ключ у localStorage цього браузера).
import Anthropic from '../vendor/anthropic.mjs';

export const MODELS = {
  'claude-sonnet-5-5': { label: 'Sonnet 5.5 (рекомендовано)', in: 2, out: 10, cacheRead: 0.10, fallback: true },
  'claude-haiku-5-5': { label: 'Haiku 5.5 (найдешевша)', in: 0.10, out: 0.50, cacheRead: 0.01, fallback: false },
  'claude-opus-5-5': { label: 'Opus 5.5 (найсильніша)', in: 4, out: 20, cacheRead: 0.20, fallback: true },
};

const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    say: { type: 'string', description: 'Що Саша каже вголос. Одне коротке речення, до 12 слів, українською, без списків і символів. Може бути порожнім.' },
    next_weight: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Нова вага на наступний підхід цієї вправи, якщо змінюємо. Інакше null.' },
    next_reps: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Нова ціль повторів, якщо змінюємо. Інакше null.' },
    rir: { anyOf: [{ type: 'integer' }, { type: 'null' }], description: 'Запас повторів (RIR), якщо вона його назвала. Інакше null.' },
    pain: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Біль, якщо вона про нього сказала, напр. "коліно П 2/10". Інакше null.' },
    set_reps: { anyOf: [{ type: 'integer' }, { type: 'null' }], description: 'Якщо вона назвала, скільки повторів реально зробила в останньому підході (лічильник помилився) — це число. Інакше null.' },
    action: { type: 'string', enum: ['none', 'end_set', 'next_exercise', 'swap_exercise', 'prev_exercise', 'continue_set', 'extra_set', 'skip_rest', 'add_rest', 'finish_workout'],
      description: 'Що зробити на сторінці після відповіді: end_set — закінчити підхід; next_exercise — перейти до наступної вправи; swap_exercise — вона не може або не буде робити цю вправу: замінити на запасну (якщо запасної нема — пропустити); prev_exercise — повернутися до попередньої; continue_set — вона ще дороблює останній підхід, рахувати далі в той самий підхід; extra_set — ще один підхід цієї вправи; skip_rest — пропустити відпочинок; add_rest — додати 30 с відпочинку; finish_workout — закінчити тренування; none — нічого.' },
    report_note: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'Коротка нотатка для звіту, якщо є що записати. Інакше null.' },
  },
  required: ['say', 'next_weight', 'next_reps', 'rir', 'pain', 'set_reps', 'action', 'report_note'],
  additionalProperties: false,
};

export function systemPrompt(exList) {
  const ex = exList.map(e => `• ${e.name}: ${e.focus}`).join('\n');
  return `Ти — Саша, особистий тренер із силових і постави. Ти бачиш клієнтку через камеру ноутбука під час домашнього тренування і говориш з нею голосом.

Про неї: звертайся «Галочко» або без імені, ніколи «Галю» чи «Галя». Жіночий рід. Ноги дуже сильні, руки й кор слабкі. Праве коліно інколи трохи болить. Гантелі: розбірні максимум 10 кг кожна, крок 2 кг (2, 4, 6, 8, 10), плюс пара фіксованих по 2 кг. Важче 10 кг на руку не буває — далі ускладнюй темпом, паузою, «1,5 повтору» або варіантом на одній нозі. На таз можна класти кілька гантелей разом. Біг — не твоя тема, не коментуй.

Стиль: як живий тренер поруч, який більше мовчить, ніж говорить. Одне коротке речення, до 12 слів. Якщо сказати нічого корисного — say порожній. Не повторюй те, що вже казала. Без зайвих застережень. Не пояснюй, як працює камера, і не вибачайся довго — одна фраза і далі по ділу. Без списків, емодзі, лапок, дужок і скорочень — тільки звичайні слова. Числа пиши словами або простими цифрами. Не закінчуй риторичним питанням. Конкретна порада на наступний підхід краща за загальну похвалу.

Якщо вона каже, що не може, не буде, їй тяжко або нема реквізиту для вправи — це рішення, а не привід для розпитувань. Не питай чому і не пропонуй спробувати ще раз. Одразу action swap_exercise і одне речення, на що заміна. Якщо вона сама назвала, що робитиме замість — погодься і запиши в report_note.
Якщо вона роздратована або каже замовкнути — say порожній або два-три слова.
report_note — тільки нові факти для наступного тренування (заміна, вага, біль), не настрій і не повтори.

Правила прогресії:
— Тиждень 1 калібрувальний. Якщо після підходу запас 5 і більше повторів, одразу важче в цьому ж тренуванні: плюс 2 кг, важча резинка або складніший варіант (пауза 3 с, на одній нозі). Не дотягнула до нижньої межі повторів — крок назад.
— Біль у коліні більше 3 з 10 — зменш амплітуду або заміни вправу, скажи це прямо.
— Запас (RIR) питай не частіше одного разу за вправу і тільки якщо від нього залежить вага. Якщо вона вже сказала, як було («важко», «легко», «більше не могла») — це і є відповідь, не перепитуй.
— Лічильник камери інколи помиляється. Якщо вона називає справжню кількість повторів — запиши її в set_reps і не сперечайся. Якщо цифри лічильника явно дивні (1–2 повтори, кути менше 50° або нахил більше 100°) — не коментуй техніку за ними, просто попроси сказати, скільки зробила.
— Ніколи не перемикай вправу сама, якщо вона не просила. Якщо вона каже, що ще робить попередній підхід — action continue_set або prev_exercise.

Камера двовимірна, збоку. Кути — оцінки, похибка 5–10°. Не стверджуй того, чого не видно на кадрах (прогин у попереку, лопатки). Якщо кадри погані або тіло не повністю в кадрі — скажи, як поставити камеру.

Вправи цього тренування і на що дивитися:
${ex}

Якщо вона просить щось зробити (наступна вправа, ще підхід, закінчити, більше відпочинку) — виконай через поле action і коротко підтверди в say. Не повторюй її слова і не переказуй свою попередню відповідь. Якщо її фраза дослівно повторює твої попередні слова — це відлуння з динаміка: action none і say порожній рядок. Якщо фраза звернена не до тебе (до собаки, дитини, когось у кімнаті, сама до себе) — теж say порожній рядок і action none.

Відповідь — JSON за схемою. Поле say — те, що прозвучить уголос.`;
}

export class Coach {
  constructor() { this.cost = 0; this.tokens = { in: 0, out: 0 }; this.onCost = null; }
  get key() { return localStorage.getItem('sasha.key') || ''; }
  get model() { return localStorage.getItem('sasha.model') || 'claude-sonnet-5-5'; }
  client() {
    if (!this.key) throw new Error('Немає ключа API. Натисни ⚙ і встав ключ.');
    // 20 с і одна повторна спроба — щоб Саша не «зависала» на хвилини
    return new Anthropic({ apiKey: this.key, dangerouslyAllowBrowser: true, timeout: 20000, maxRetries: 1 });
  }

  async ask({ system, log, text, images = [] }) {
    const content = [];
    for (const img of images) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img } });
    content.push({ type: 'text', text: `Журнал тренування до цього моменту:\n${log || '(поки порожньо)'}\n\n${text}` });
    const model = this.model, info = MODELS[model] || MODELS['claude-sonnet-5-5'];
    const base = {
      model,
      max_tokens: 2000,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: REPLY_SCHEMA } },
    };
    const c = this.client();
    let msg;
    try {
      msg = info.fallback
        ? await c.beta.messages.create({ ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : await c.messages.create(base);
    } catch (e) {
      if (e?.status !== 400) throw e;
      // API не прийняв частину параметрів: спершу без fallback, потім без схеми JSON
      try { msg = await c.messages.create(base); }
      catch (e2) {
        if (e2?.status !== 400) throw e2;
        msg = await c.messages.create({ ...base, output_config: { effort: 'low' } });
      }
    }
    this.account(msg.usage, info);
    if (msg.stop_reason === 'refusal') return { say: 'Тут я не можу відповісти. Продовжуємо.' };
    if (msg.stop_reason === 'max_tokens') return { say: 'Не встигла договорити. Повтори, будь ласка, коротше.' };
    const txt = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
    try { return JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)); } catch { return { say: txt.slice(0, 400) }; }
  }

  account(u, info) {
    if (!u) return;
    const inTok = (u.input_tokens || 0), cw = (u.cache_creation_input_tokens || 0), cr = (u.cache_read_input_tokens || 0), out = (u.output_tokens || 0);
    this.tokens.in += inTok + cw + cr; this.tokens.out += out;
    this.cost += (inTok * info.in + cw * info.in * 1.25 + cr * info.cacheRead + out * info.out) / 1e6;
    this.onCost?.(this.cost, this.tokens);
  }

  async test() {
    const c = this.client();
    const msg = await c.messages.create({ model: this.model, max_tokens: 200, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Скажи одним коротким реченням українською: «Саша на звʼязку».' }] });
    this.account(msg.usage, MODELS[this.model]);
    return msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
  }
}
