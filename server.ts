import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getHealthResult,
  handleCreativeRequest,
  handleProposalRequest,
  handleReportRequest,
} from './api/_lib/aiHandlers';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    const result = getHealthResult();
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/proposal', async (req, res) => {
    const result = await handleProposalRequest(req.body, req.ip || req.socket.remoteAddress || 'unknown');
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/report', async (req, res) => {
    const result = await handleReportRequest(req.body, req.ip || req.socket.remoteAddress || 'unknown');
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/creative', async (req, res) => {
    const result = await handleCreativeRequest(req.body, req.ip || req.socket.remoteAddress || 'unknown');
    res.status(result.status).json(result.body);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Studio ERP listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Meridian Studio ERP server:', err);
  process.exit(1);
});
