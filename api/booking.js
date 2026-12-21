/**
 * Vercel Serverless Function: POST /api/booking
 * Receives booking form data from Puhdas Koti and forwards a formatted
 * HTML notification to Telegram via the Bot API.
 */

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return res.status(500).json({ error: 'Telegram environment variables are not configured' });
  }

  let payload = req.body;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch (_) {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }
  }

  const {
    firstName = '',
    lastName = '',
    email = '',
    phone = '',
    service = '',
    bedroom = '',
    bathroom = '',
    message = '',
    lang = 'fi',
    website = '' // Honeypot field for simple spam bots
  } = payload || {};

  // Silently accept honeypot submissions so bots think they succeeded
  if (String(website).trim().length > 0) {
    return res.status(200).json({ ok: true });
  }

  const cleanFirstName = String(firstName).trim();
  const cleanEmail = String(email).trim();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);

  if (!cleanFirstName || !emailValid) {
    return res.status(400).json({ error: 'First name and a valid email are required' });
  }

  const fullName = `${cleanFirstName} ${String(lastName).trim()}`.trim();
  const clientIp = getClientIp(req);
  const timestamp = new Date().toISOString();

  const text = [
    '<b>Новий запит на бронювання</b>',
    '',
    `<b>Клієнт:</b> ${escapeHtml(fullName)}`,
    `<b>Емейл:</b> ${escapeHtml(cleanEmail)}`,
    `<b>Телефон:</b> ${escapeHtml(String(phone).trim() || '—')}`,
    `<b>Послуга:</b> ${escapeHtml(String(service).trim() || '—')}`,
    `<b>Розмір / тривалість:</b> ${escapeHtml(String(bedroom).trim() || '—')}`,
    `<b>Ванна кімната / об’єкт:</b> ${escapeHtml(String(bathroom).trim() || '—')}`,
    `<b>Мова:</b> ${escapeHtml(String(lang).toUpperCase())}`,
    `<b>Повідомлення:</b>\n${escapeHtml(String(message).trim() || '—')}`,
    '',
    '<b>Статус:</b> 🆕 Новий'
  ].join('\n');

  try {
    const tgResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [
              { text: '⏳ Очікується', callback_data: 'st:pending' },
              { text: '📅 Призначено', callback_data: 'st:scheduled' }
            ],
            [
              { text: '🏠 Очікує на візит', callback_data: 'st:awaiting_visit' },
              { text: '✅ Закрито', callback_data: 'st:done' }
            ]
          ]
        }
      })
    });

    if (!tgResponse.ok) {
      const errorText = await tgResponse.text();
      return res.status(502).json({ error: 'Telegram API error', details: errorText });
    }

    return res.status(200).json({ ok: true });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to deliver Telegram notification' });
  }
}
