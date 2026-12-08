import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../auth.ts';
import { db } from '../db.ts';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const rows = db
    .prepare(
      `SELECT id, title, message, type, link, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 60`
    )
    .all(userId) as Array<{
    id: string;
    title: string;
    message: string;
    type: string;
    link: string;
    is_read: number;
    created_at: string;
  }>;

  const unreadCount = rows.filter((r) => r.is_read === 0).length;

  res.json({
    notifications: rows.map((r) => ({
      id: r.id,
      title: r.title,
      message: r.message,
      type: r.type,
      link: r.link,
      isRead: r.is_read === 1,
      createdAt: r.created_at,
    })),
    unreadCount,
  });
});

notificationsRouter.patch('/:id/read', (req: AuthenticatedRequest, res) => {
  const result = db
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  res.json({ ok: true });
});

notificationsRouter.post('/read-all', (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});
