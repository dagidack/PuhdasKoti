const STATUS_LABELS = {
  pending: '⏳ Ожидает подтверждения',
  scheduled: '📅 Написал, время назначено',
  awaiting_visit: '🏠 Ждёт визита',
  done: '✅ Обработан'
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const allowedChatId = String(process.env.TELEGRAM_CHAT_ID || '');
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';

  if (secret && req.headers['x-telegram-bot-api-secret-token'] !== secret) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const update = req.body || {};
  const cb = update.callback_query;
  if (!cb || !token) {
    return res.status(200).json({ ok: true });
  }

  const msg = cb.message;
  const chatId = String(msg?.chat?.id || '');
  const messageId = msg?.message_id;
  const data = String(cb.data || '');

  // Защита: реагируем только на кнопки из вашей группы заявок
  if (!messageId || (allowedChatId && chatId !== allowedChatId)) {
    return res.status(200).json({ ok: true });
  }

  const statusKey = data.startsWith('st:') ? data.slice(3) : '';
  const statusText = STATUS_LABELS[statusKey];
  const actor = cb.from?.first_name || cb.from?.username || 'менеджер';

  try {
    await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: cb.id,
        text: statusText ? `Статус: ${statusText}` : 'Готово'
      })
    });

    if (statusText && typeof msg.text === 'string') {
      const statusLine = `<b>Статус:</b> ${statusText} (${actor})`;
      const baseText = msg.text.includes('\n\nСтатус:')
        ? msg.text.slice(0, msg.text.indexOf('\n\nСтатус:'))
        : msg.text;

      // Пересобираем HTML-экранированный текст с актуальным статусом
      const escapeHtml = (v) => String(v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

      const updatedText = `${escapeHtml(baseText)}\n\n${statusLine}`;

      await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          text: updatedText,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: msg.reply_markup
        })
      });
    }
  } catch (_) {
    // Не роняем webhook, чтобы Telegram не заспамил ретраями
  }

  return res.status(200).json({ ok: true });
}