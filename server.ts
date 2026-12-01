import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getFriendlyError,
  handleHealth,
  handleStoryboardGenerate,
  handleStoryboardRegenerateBeat,
  handleTtsBeat,
  handleTtsFilm,
} from './lib/geminiHandlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json({ limit: '4mb' }));

app.get('/api/health', (req: Request, res: Response) => {
  const result = handleHealth(req.originalUrl);
  res.status(result.status).json(result.body);
});

app.post('/api/storyboard/generate', async (req: Request, res: Response) => {
  const result = await handleStoryboardGenerate(req.body, req.originalUrl);
  res.status(result.status).json(result.body);
});

app.post('/api/storyboard/regenerate-beat', async (req: Request, res: Response) => {
  const result = await handleStoryboardRegenerateBeat(req.body, req.originalUrl);
  res.status(result.status).json(result.body);
});

app.post('/api/tts/film', async (req: Request, res: Response) => {
  const result = await handleTtsFilm(req.body, req.originalUrl);
  res.status(result.status).json(result.body);
});

app.post('/api/tts/beat', async (req: Request, res: Response) => {
  const result = await handleTtsBeat(req.body, req.originalUrl);
  res.status(result.status).json(result.body);
});

// Ensure unmatched /api/* routes and Express errors always return JSON, never HTML
app.use('/api', (req: Request, res: Response) => {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    status: 404,
    path: req.originalUrl,
  });
});

app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api')) {
    const { status, message } = getFriendlyError(err);
    res.status(status).json({ error: message, status, path: req.originalUrl });
    return;
  }
  next(err);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Let's Make Movie! server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
