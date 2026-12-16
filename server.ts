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
} from './api/_lib/aiHandlers.ts';
import {
  checkGeneralApiRateLimit,
  getSecurityHeaders,
  handleAdminChangePassword,
  handleAdminLogin,
  handleAdminLogout,
  handleAdminSetup,
  handleAdminVerify,
  handleAuthStatus,
  handleRevokeAllSessions,
  handleSecurityAudit,
} from './api/_lib/securityAuth.ts';
import { handleLeadSearchRequest } from './api/_lib/leadSearch.ts';
import { handleLeadAnalyzeRequest } from './api/_lib/leadAnalyzer.ts';
import { getOwnerPushProviderStatus, handleOwnerPushRequest } from './api/_lib/ownerPush.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Larger body parser for full PDF/image/spreadsheet AI lead document analysis
  app.post('/api/leads/analyze', express.json({ limit: '12mb' }), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sec = getSecurityHeaders(IS_PROD);
    for (const [k, v] of Object.entries(sec)) {
      if (k !== 'Cache-Control') res.setHeader(k, v);
    }
    const result = await handleLeadAnalyzeRequest(
      req.body,
      req.ip || req.socket.remoteAddress || 'unknown',
    );
    res.status(result.status).json(result.body);
  });

  app.use(express.json({ limit: '256kb' }));

  // Global security headers middleware (no X-Frame-Options so AI Studio preview iframe works)
  app.use((_req, res, next) => {
    const sec = getSecurityHeaders(IS_PROD);
    for (const [k, v] of Object.entries(sec)) {
      if (k !== 'Cache-Control') res.setHeader(k, v);
    }
    next();
  });

  // Rate limiting & no-store cache headers on all /api/* routes
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.method === 'GET' &&
      (req.path === '/health' || req.path === '/auth/status' || req.path === '/auth/verify')
    ) {
      next();
      return;
    }
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const rl = checkGeneralApiRateLimit(ip);
    for (const [k, v] of Object.entries(rl.headers)) {
      res.setHeader(k, v);
    }
    if (!rl.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const result = getHealthResult();
    res.status(result.status).json(result.body);
  });

  // Hardened Admin Authentication & Security Audit API
  app.get('/api/auth/status', (_req, res) => {
    const result = handleAuthStatus();
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/admin-setup', (req, res) => {
    const result = handleAdminSetup(req.body, req.ip || req.socket.remoteAddress || 'unknown');
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
    }
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const result = handleAdminLogin(req.body, req.ip || req.socket.remoteAddress || 'unknown');
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
    }
    res.status(result.status).json(result.body);
  });

  app.get('/api/auth/verify', (req, res) => {
    const result = handleAdminVerify(req.headers.authorization);
    res.status(result.status).json(result.body);
  });

  app.get('/api/auth/security-audit', (req, res) => {
    const result = handleSecurityAudit(req.headers.authorization);
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/logout', (req, res) => {
    const result = handleAdminLogout(
      req.headers.authorization,
      req.ip || req.socket.remoteAddress || 'unknown',
    );
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/revoke-all', (req, res) => {
    const result = handleRevokeAllSessions(
      req.headers.authorization,
      req.ip || req.socket.remoteAddress || 'unknown',
    );
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/change-password', (req, res) => {
    const result = handleAdminChangePassword(
      req.headers.authorization,
      req.body,
      req.ip || req.socket.remoteAddress || 'unknown',
    );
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

  app.post('/api/leads/search', async (req, res) => {
    const result = await handleLeadSearchRequest(
      req.body,
      req.ip || req.socket.remoteAddress || 'unknown',
    );
    res.status(result.status).json(result.body);
  });

  app.get('/api/owner-notes/push-status', (_req, res) => {
    res.status(200).json(getOwnerPushProviderStatus());
  });

  app.post('/api/owner-notes/push', async (req, res) => {
    const result = await handleOwnerPushRequest(
      req.body,
      req.ip || req.socket.remoteAddress || 'unknown',
    );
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
    app.get(['/manifest.webmanifest', '/manifest.json'], (_req, res) => {
      const manifestFile = path.join(distDir, 'manifest.webmanifest');
      if (fs.existsSync(manifestFile)) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.sendFile(manifestFile);
      } else {
        res.status(404).end();
      }
    });
    app.get('/sw.js', (_req, res) => {
      const swFile = path.join(distDir, 'sw.js');
      if (fs.existsSync(swFile)) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Service-Worker-Allowed', '/');
        res.sendFile(swFile);
      } else {
        res.status(404).end();
      }
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Desi Muchads ERP listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Desi Muchads ERP server:', err);
  process.exit(1);
});
