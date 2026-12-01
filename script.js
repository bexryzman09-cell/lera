(() => {
  'use strict';

  const NAME = 'Лера';

  /* ------------------------------------------------------------------
     Порядок экранов. Чтобы добавить вопрос — добавь объект type: 'text'.
     label — как поле будет подписано в сообщении в Telegram.
     ------------------------------------------------------------------ */
  const FLOW = [
    { type: 'color' },
    { type: 'text', key: 'anime', label: 'Любимое аниме', title: 'Какое у тебя любимое аниме?', placeholder: 'Название' },
    { type: 'consent' },
    { type: 'text', key: 'food', label: 'Любимая еда', title: 'Какая у тебя любимая еда?', placeholder: 'Что угодно' },
    { type: 'text', key: 'game', label: 'Любимая игра', title: 'Какая у тебя любимая игра?', placeholder: 'Название' },
    { type: 'text', key: 'music', label: 'Музыка на репите', title: 'Что слушаешь на репите?', placeholder: 'Исполнитель или песня' },
    { type: 'text', key: 'note', label: 'От себя', title: 'Хочешь что-нибудь добавить?', placeholder: 'Необязательно', required: false, multiline: true },
    { type: 'done' },
  ];

  // Что пишет кнопка «Нет», пока её пытаются поймать
  const NO_LINES = ['нет', 'не поймал', 'неа', 'мимо', 'ещё попытка?', 'не-а', 'так и знал', 'может, всё-таки «Да»?'];

  const COLOR_LABELS = { r: 'Красный', g: 'Зелёный', b: 'Синий' };

  const state = {
    step: 0,
    color: { r: 124, g: 92, b: 255 },
    answers: {},
    noAttempts: 0,
    sent: false,
  };

  const stage = document.getElementById('stage');
  const progress = document.getElementById('progress');
  const themeMeta = document.getElementById('themeColor');
  const rootStyle = document.documentElement.style;

  /* ---------------------------- утилиты ---------------------------- */

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const rand = (min, max) => min + Math.random() * (max - min);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toHex = ({ r, g, b }) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return [h, s * 100, l * 100];
  }

  function hslToRgb(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map((x) => Math.round(x * 255));
  }

  function luminance(r, g, b) {
    const f = (c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }

  /* ----------------------- тема от выбранного цвета ----------------------- */

  function applyTheme({ r, g, b }) {
    const [h, s] = rgbToHsl(r, g, b);
    const gray = s < 8; // чёрный/белый/серый — без оттенка

    // акцент: сам цвет; если он слишком тёмный для тёмного фона — осветляем
    let [ar, ag, ab] = [r, g, b];
    if (luminance(r, g, b) < 0.12) {
      [ar, ag, ab] = hslToRgb(h, gray ? 0 : Math.max(s, 40), 66);
    }
    const accentLum = luminance(ar, ag, ab);
    const contrastWhite = 1.05 / (accentLum + 0.05);
    const contrastDark = (accentLum + 0.05) / 0.0556;

    const bgSat = gray ? 0 : clamp(s * 0.6, 18, 55);
    const bg = `hsl(${h.toFixed(0)}, ${bgSat.toFixed(0)}%, 11%)`;
    const textSat = gray ? 0 : 30;

    rootStyle.setProperty('--pick', `rgb(${r}, ${g}, ${b})`);
    rootStyle.setProperty('--accent', `rgb(${ar}, ${ag}, ${ab})`);
    rootStyle.setProperty('--on-accent', contrastDark > contrastWhite ? '#14101b' : '#ffffff');
    rootStyle.setProperty('--glow', `rgba(${ar}, ${ag}, ${ab}, 0.28)`);
    rootStyle.setProperty('--bg', bg);
    rootStyle.setProperty('--text', `hsl(${h.toFixed(0)}, ${textSat}%, 95%)`);
    rootStyle.setProperty('--muted', `hsl(${h.toFixed(0)}, ${gray ? 0 : 14}%, 72%)`);
    rootStyle.setProperty('--line', `hsla(${h.toFixed(0)}, ${textSat}%, 95%, 0.28)`);
    themeMeta.setAttribute('content', bg);
  }

  /* ----------------------------- рендер ----------------------------- */

  function renderProgress() {
    const total = FLOW.length - 1; // без финального экрана
    const dots = [];
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('i');
      if (i < state.step) dot.className = 'done';
      else if (i === state.step) dot.className = 'now';
      dots.push(dot);
    }
    progress.replaceChildren(...dots);
  }

  function render() {
    const step = FLOW[state.step];
    renderProgress();
    const section = document.createElement('section');
    section.className = 'step step--' + step.type;
    stage.replaceChildren(section);
    const renderers = { color: renderColor, text: renderText, consent: renderConsent, done: renderDone };
    renderers[step.type](section, step);
  }

  function next() {
    state.step = Math.min(state.step + 1, FLOW.length - 1);
    render();
  }

  /* ---------------------- экран 1: выбор цвета (RGB) ---------------------- */

  function renderColor(root) {
    root.innerHTML = `
      <div class="swatch" aria-hidden="true"></div>
      <h1>Выбери любимый цвет</h1>
      <p class="hint">Двигай ползунки: сайт перекрасится под него.</p>
      <div class="sliders">
        ${['r', 'g', 'b'].map((k) => `
          <label class="slider">
            <span>${COLOR_LABELS[k]}</span>
            <input type="range" min="0" max="255" step="1" data-k="${k}" aria-label="${COLOR_LABELS[k]}">
            <output data-o="${k}"></output>
          </label>`).join('')}
      </div>
      <p class="hex" id="hex"></p>
      <div class="actions"><button class="btn" type="button" id="next">Это он</button></div>`;

    const hexEl = root.querySelector('#hex');

    function sync() {
      const { r, g, b } = state.color;
      const tracks = {
        r: `linear-gradient(90deg, rgb(0, ${g}, ${b}), rgb(255, ${g}, ${b}))`,
        g: `linear-gradient(90deg, rgb(${r}, 0, ${b}), rgb(${r}, 255, ${b}))`,
        b: `linear-gradient(90deg, rgb(${r}, ${g}, 0), rgb(${r}, ${g}, 255))`,
      };
      root.querySelectorAll('input[type="range"]').forEach((input) => {
        const k = input.dataset.k;
        input.value = state.color[k];
        input.style.setProperty('--track', tracks[k]);
        root.querySelector(`output[data-o="${k}"]`).textContent = state.color[k];
      });
      hexEl.textContent = toHex(state.color);
      applyTheme(state.color);
    }

    root.querySelectorAll('input[type="range"]').forEach((input) => {
      input.addEventListener('input', () => {
        state.color[input.dataset.k] = Number(input.value);
        sync();
      });
    });
    root.querySelector('#next').addEventListener('click', next);
    sync();
  }

  /* --------------------- текстовые вопросы (аниме, еда...) --------------------- */

  function renderText(root, q) {
    const isLast = FLOW[state.step + 1] && FLOW[state.step + 1].type === 'done';
    const required = q.required !== false;
    const placeholder = esc(q.placeholder || '');

    const field = q.multiline
      ? `<textarea class="field" id="answer" rows="3" maxlength="500" placeholder="${placeholder}" autocomplete="off"></textarea>`
      : `<input class="field" id="answer" type="text" maxlength="200" placeholder="${placeholder}" autocomplete="off" enterkeyhint="${isLast ? 'send' : 'next'}">`;

    root.innerHTML = `
      <form novalidate>
        <h1><label for="answer">${esc(q.title)}</label></h1>
        ${field}
        <div class="actions"><button class="btn" type="submit">${isLast ? 'Отправить' : 'Дальше'}</button></div>
      </form>`;

    const form = root.querySelector('form');
    const input = root.querySelector('#answer');
    const button = root.querySelector('button');
    input.value = state.answers[q.key] || '';

    const update = () => { button.disabled = required && !input.value.trim(); };
    input.addEventListener('input', update);
    update();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = input.value.trim();
      if (required && !value) { input.focus(); return; }
      state.answers[q.key] = value;
      next();
    });

    input.focus({ preventScroll: true });
  }

  /* ----------------- «Продолжать, Лера?» + убегающая кнопка ----------------- */

  function renderConsent(root) {
    root.innerHTML = `
      <h1>Продолжать, ${esc(NAME)}?</h1>
      <div class="actions">
        <button class="btn yes" type="button" id="yes">Да</button>
        <button class="btn btn--ghost" type="button" id="no">Нет</button>
      </div>`;

    const yes = root.querySelector('#yes');
    const no = root.querySelector('#no');
    const stopRunaway = setupRunaway(yes, no);

    yes.addEventListener('click', () => {
      stopRunaway();
      next();
    });
    yes.focus({ preventScroll: true });
  }

  function setupRunaway(yes, no) {
    const pad = 12;
    let tries = 0;
    let spacer = null;

    // при первой попытке «Нет» выходит из потока и становится fixed
    function detach() {
      if (spacer) return;
      const r = no.getBoundingClientRect();
      spacer = document.createElement('span');
      spacer.className = 'spacer';
      spacer.style.width = r.width + 'px';
      spacer.style.height = r.height + 'px';
      no.before(spacer);
      no.classList.add('btn--run');
      no.style.left = r.left + 'px';
      no.style.top = r.top + 'px';
      void no.offsetWidth; // фиксируем стартовую позицию, чтобы сработала анимация
    }

    function place() {
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const w = no.offsetWidth;
      const h = no.offsetHeight;
      const goLeft = tries % 2 === 1; // 1-я попытка влево, 2-я вправо, и так далее
      const yesRect = yes.getBoundingClientRect();
      const cur = no.getBoundingClientRect();

      const xMin = goLeft ? pad : Math.max(pad, vw / 2);
      const xMax = goLeft ? Math.max(pad, vw / 2 - w) : Math.max(pad, vw - w - pad);
      const yMin = pad + 40;
      const yMax = Math.max(yMin, vh - h - pad);

      let x = pad;
      let y = yMin;
      for (let i = 0; i < 14; i++) {
        x = rand(xMin, Math.max(xMin, xMax));
        y = rand(yMin, yMax);
        const hitsYes = x < yesRect.right + 16 && x + w > yesRect.left - 16 && y < yesRect.bottom + 16 && y + h > yesRect.top - 16;
        const tooClose = Math.hypot(x - cur.left, y - cur.top) < 90;
        if (!hitsYes && !tooClose) break;
      }
      no.style.left = clamp(x, pad, Math.max(pad, vw - w - pad)) + 'px';
      no.style.top = y + 'px';
    }

    function dodge() {
      detach();
      tries += 1;
      state.noAttempts = tries;
      no.textContent = NO_LINES[(tries - 1) % NO_LINES.length];
      yes.style.setProperty('--grow', (1 + Math.min(tries, 8) * 0.06).toFixed(2));
      place();
    }

    // мышь: убегает при наведении; телефон: убегает при касании; клавиатура: при Enter
    no.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') dodge(); });
    no.addEventListener('pointerdown', (e) => { e.preventDefault(); dodge(); });
    no.addEventListener('click', (e) => { e.preventDefault(); dodge(); });

    const onResize = () => {
      if (!spacer) return;
      const vw = document.documentElement.clientWidth;
      const w = no.offsetWidth;
      const h = no.offsetHeight;
      no.style.left = clamp(parseFloat(no.style.left), pad, Math.max(pad, vw - w - pad)) + 'px';
      no.style.top = clamp(parseFloat(no.style.top), pad, Math.max(pad, window.innerHeight - h - pad)) + 'px';
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }

  /* ---------------------- финал + отправка в Telegram ---------------------- */

  function buildPayload(partial) {
    return {
      name: NAME,
      partial,
      color: state.color,
      noAttempts: state.noAttempts,
      answers: FLOW
        .filter((q) => q.type === 'text' && state.answers[q.key])
        .map((q) => ({ label: q.label, value: state.answers[q.key] })),
    };
  }

  async function submit() {
    const res = await fetch('/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(false)),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    state.sent = true;
  }

  function renderDone(root) {
    root.innerHTML = `
      <div class="swatch swatch--small" aria-hidden="true"></div>
      <h1 id="doneTitle"></h1>
      <p class="hint" id="doneText"></p>
      <div class="actions"><button class="btn" type="button" id="retry" hidden>Отправить ещё раз</button></div>`;

    const title = root.querySelector('#doneTitle');
    const text = root.querySelector('#doneText');
    const retry = root.querySelector('#retry');

    async function run() {
      retry.hidden = true;
      title.textContent = 'Отправляю…';
      text.textContent = '';
      try {
        await submit();
        title.textContent = `Спасибо, ${NAME}!`;
        text.textContent = 'Ответы отправлены.';
      } catch (err) {
        title.textContent = 'Не получилось отправить';
        text.textContent = 'Проверь интернет и нажми кнопку ещё раз.';
        retry.hidden = false;
        retry.focus({ preventScroll: true });
      }
    }

    retry.addEventListener('click', run);
    run();
  }

  // если закрыла страницу, не дойдя до конца, — отправляем то, что успела ответить
  window.addEventListener('pagehide', () => {
    if (state.sent || state.step === 0 || !navigator.sendBeacon) return;
    const partial = FLOW[state.step].type !== 'done';
    const blob = new Blob([JSON.stringify(buildPayload(partial))], { type: 'application/json' });
    navigator.sendBeacon('/api/send', blob);
  });

  applyTheme(state.color);
  render();
})();
