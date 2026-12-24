import { z } from 'zod';
import { storedText, validate } from '../middleware/validate.js';
import { postChat } from '../services/chatService.js';

const chat = z.object({ text: storedText.max(500).trim().min(1) });

export function chatRoutes(app, { pool, events, ai, authenticate, limit }) {
  app.post('/api/matches/:id/chat', authenticate, limit('chat', 5, 10000, req => req.user.id), async (req, res) => {
    const { text } = validate(chat, req.body);
    const message = await postChat(pool, events, ai, req.params.id, req.user.id, text);
    res.status(201).json(message);
  });
}
