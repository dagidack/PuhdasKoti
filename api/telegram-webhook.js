const BUTTONS = [
  [
    { key: 'pending', label: '⏳ Очікується' },
    { key: 'scheduled', label: '📅 Призначено' }
  ],
  [
    { key: 'awaiting_visit', label: '🏠 Очікує на візит' },
    { key: 'done', label: '✅ Закрито' }
  ]
];

const STATUS_LABELS = Object.fromEntries(
  BUTTONS.flat().map((btn) => [btn.key, btn.label])
);

function buildKeyboard(activeKey) {
  return {
    inline_keyboard: BUTTONS.map((row) =>
      row.map((btn) => ({
        text: btn.key === activeKey ? `🟢 ${btn.label}` : btn.label,
        callback_data: `st:${btn.key}`
      }))
    )
  };
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const allowedChatId = String(process.env.TELEGRAM_CHAT_ID || '').trim();
  const secret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();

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

  if (!messageId || (allowedChatId && chatId !== allowedChatId)) {
    console.warn('Webhook chat mismatch:', { chatId, allowedChatId });
    return res.status(200).json({ ok: true });
  }

  const statusKey = data.startsWith('st:') ? data.slice(3) : '';
  const statusText = STATUS_LABELS[statusKey];
  const actor = escapeHtml(cb.from?.first_name || cb.from?.username || 'менеджер');

  try {
    // Сначала закрываем "Loading..." у пользователя
    await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: cb.id,
        text: statusText ? `Статус: ${statusText}` : 'Готово'
      })
    });

    if (statusText && typeof msg.text === 'string') {
      const baseText = msg.text.replace(/\n\nСтатус:[\s\S]*$/, '').trimEnd();
      const updatedText = `${escapeHtml(baseText)}\n\n<b>Статус:</b> ${statusText} (${actor})`;

      const editRes = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          text: updatedText,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: buildKeyboard(statusKey)
        })
      });

      if (!editRes.ok) {
        const errText = await editRes.text();
        console.error('editMessageText failed:', editRes.status, errText);
      }
    }
  } catch (err) {
    console.error('Webhook error:', err);
  }

  return res.status(200).json({ ok: true });
}
