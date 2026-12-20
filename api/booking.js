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
    '<b>🧹 Uusi varauspyyntö — Puhdas Koti</b>',
    '',
    `<b>Asiakas:</b> ${escapeHtml(fullName)}`,
    `<b>Sähköposti:</b> ${escapeHtml(cleanEmail)}`,
    `<b>Puhelin:</b> ${escapeHtml(String(phone).trim() || '—')}`,
    `<b>Palvelu:</b> ${escapeHtml(String(service).trim() || '—')}`,
    `<b>Koko / kesto:</b> ${escapeHtml(String(bedroom).trim() || '—')}`,
    `<b>Kylpyhuone / kohde:</b> ${escapeHtml(String(bathroom).trim() || '—')}`,
    `<b>Kieli:</b> ${escapeHtml(String(lang).toUpperCase())}`,
    `<b>Viesti:</b>\n${escapeHtml(String(message).trim() || '—')}`,
    '',
    `<code>IP: ${escapeHtml(clientIp)} · ${escapeHtml(timestamp)}</code>`
  ].join('\n');

  try {
    const tgResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true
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
