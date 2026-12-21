/**
 * Citizen status notifications (SMS / WhatsApp outbox).
 * Messages are queued in the `notifications` table in both languages. A real
 * gateway can be plugged in with NOTIFY_WEBHOOK; without it they stay queued
 * and are visible to the citizen in the app.
 */
const { getDb } = require('../db/schema');

function notify(userId, message, messageKn, channel = 'sms') {
  if (!userId) return;
  try {
    const db = getDb();
    const r = db.prepare('INSERT INTO notifications (user_id, channel, message, message_kn) VALUES (?,?,?,?)')
      .run(userId, channel, message, messageKn || null);
    if (process.env.NOTIFY_WEBHOOK) {
      fetch(process.env.NOTIFY_WEBHOOK, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: r.lastInsertRowid, user_id: userId, channel, message, message_kn: messageKn }),
      }).then(() => db.prepare("UPDATE notifications SET status='sent' WHERE id=?").run(r.lastInsertRowid))
        .catch(() => {});
    }
  } catch (e) {
    console.error('[NOTIFY]', e.message);
  }
}

module.exports = { notify };
