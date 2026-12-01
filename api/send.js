// Vercel serverless function: POST /api/send
// Токен бота и chat id берутся ТОЛЬКО из переменных окружения (в браузер не попадают).

const MAX_ANSWERS = 20;
const MAX_LABEL = 100;
const MAX_VALUE = 1000;
const MAX_MESSAGE = 3800; // лимит Telegram — 4096 символов

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clean = (v, max) => (typeof v === 'string' ? v : '').trim().slice(0, max);
const isByte = (v) => Number.isInteger(v) && v >= 0 && v <= 255;

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  const token = process.env.TG_BOT_TOKEN;
  const chatId = process.env.TG_CHAT_ID;
  if (!token || !chatId) {
    return res.status(500).json({ ok: false, error: 'not_configured' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'bad_request' });
  }

  const name = clean(body.name, 60) || 'Гость';
  const c = body.color || {};
  const hasColor = isByte(c.r) && isByte(c.g) && isByte(c.b);
  const hex = hasColor ? '#' + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('') : null;
  const answers = Array.isArray(body.answers) ? body.answers.slice(0, MAX_ANSWERS) : [];

  const lines = [`<b>${body.partial ? 'Неполные ответы' : 'Ответы'}: ${esc(name)}</b>`];
  if (hex) lines.push(`Цвет: <code>${hex}</code> (rgb ${c.r}, ${c.g}, ${c.b})`);
  for (const a of answers) {
    const label = clean(a && a.label, MAX_LABEL);
    const value = clean(a && a.value, MAX_VALUE);
    if (label && value) lines.push(`${esc(label)}: ${esc(value)}`);
  }
  if (Number.isInteger(body.noAttempts) && body.noAttempts > 0) {
    lines.push(`Попыток нажать «Нет»: ${body.noAttempts}`);
  }

  // собираем сообщение построчно, чтобы не обрезать HTML-сущность посередине
  let message = '';
  for (const line of lines) {
    if (message.length + line.length + 1 > MAX_MESSAGE) break;
    message += (message ? '\n' : '') + line;
  }

  try {
    const tg = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    if (!tg.ok) {
      console.error('Telegram error', tg.status, await tg.text());
      return res.status(502).json({ ok: false, error: 'telegram' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Send failed', err && err.message);
    return res.status(502).json({ ok: false, error: 'network' });
  }
};
