import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function resolvePdfWorkerPath(): string | null {
  const candidates = [
    path.resolve(__dirname, 'public/pdf.worker.min.mjs'),
    path.resolve(__dirname, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
    path.resolve(__dirname, 'dist/pdf.worker.min.mjs'),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/pdf.worker.min.mjs', (_req, res, next) => {
    const workerPath = resolvePdfWorkerPath();
    if (!workerPath) {
      next();
      return;
    }
    res.type('application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(workerPath);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
