import express, { type NextFunction, type Request, type Response } from 'express';
import {
  getHealthResult,
  handleCallScriptRequest,
  handleCreativeRequest,
  handleLeadScoreRequest,
  handleProposalRequest,
  handleReportRequest,
} from '../api/_lib/aiHandlers.ts';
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
} from '../api/_lib/securityAuth.ts';
import { handleLeadSearchRequest } from '../api/_lib/leadSearch.ts';
import { handleLeadAnalyzeRequest } from '../api/_lib/leadAnalyzer.ts';
import {
  handleCallStudyRequest,
  handleVoiceCallNoteRequest,
} from '../api/_lib/voiceCallNotes.ts';
import { getOwnerPushProviderStatus, handleOwnerPushRequest } from '../api/_lib/ownerPush.ts';
import {
  getTeamInviteProviderStatus,
  handleSendTeamInviteRequest,
} from '../api/_lib/teamInvite.ts';
import { authenticateApiRequest } from '../api/_lib/apiAuth.ts';

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

async function requireAuthenticatedCaller(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const caller = await authenticateApiRequest(req.headers.authorization);
  if (!caller) {
    res.status(401).json({
      error:
        'Authentication required. Sign in with a verified Google/Firebase account or Admin credentials.',
    });
    return;
  }
  next();
}

export function createApiApp(): express.Express {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global security headers middleware (preserving iframe compatibility for AI Studio preview)
  app.use((_req, res, next) => {
    const sec = getSecurityHeaders(isProd);
    for (const [k, v] of Object.entries(sec)) {
      if (k !== 'Cache-Control') res.setHeader(k, v);
    }
    next();
  });

  // Rate limiting & no-store headers on all /api/* routes
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.method === 'GET' &&
      (req.path === '/health' || req.path === '/auth/status' || req.path === '/auth/verify')
    ) {
      next();
      return;
    }
    const ip = getClientIp(req);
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

  // Larger body limit only for multi-format PDF/image lead document AI analysis (auth-protected)
  app.post(
    '/api/leads/analyze',
    requireAuthenticatedCaller,
    express.json({ limit: '12mb' }),
    async (req, res) => {
      const result = await handleLeadAnalyzeRequest(req.body, getClientIp(req));
      res.status(result.status).json(result.body);
    },
  );

  // Voice call note upload route (Hinglish/Hindi/Bengali/English audio -> verbatim transcript + full CRM notes)
  app.post(
    '/api/ai/voice-call-note',
    requireAuthenticatedCaller,
    express.json({ limit: '10mb' }),
    async (req, res) => {
      const result = await handleVoiceCallNoteRequest(req.body, getClientIp(req));
      res.status(result.status).json(result.body);
    },
  );

  // Strict 256kb JSON limit for all remaining API routes
  app.use('/api', express.json({ limit: '256kb' }));

  // Clean JSON 413/400 response when oversized or malformed JSON arrives
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const maybeErr = err as { status?: number; type?: string };
    if (maybeErr?.type === 'entity.too.large' || maybeErr?.status === 413) {
      res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
      return;
    }
    if (maybeErr?.status === 400) {
      res.status(400).json({ error: 'Malformed JSON request payload.' });
      return;
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  // Public Safe Health Check (booleans & flags only, never secrets)
  app.get('/api/health', (_req, res) => {
    const result = getHealthResult();
    res.status(result.status).json(result.body);
  });

  // Admin Authentication & Session Audit API
  app.get('/api/auth/status', (_req, res) => {
    const result = handleAuthStatus();
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/admin-setup', (req, res) => {
    const result = handleAdminSetup(req.body, getClientIp(req));
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
    }
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const result = handleAdminLogin(req.body, getClientIp(req));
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
    const result = handleAdminLogout(req.headers.authorization, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/revoke-all', (req, res) => {
    const result = handleRevokeAllSessions(req.headers.authorization, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/change-password', (req, res) => {
    const result = handleAdminChangePassword(req.headers.authorization, req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  // Protected AI Copilot Routes (Firebase ID Token OR Admin Session required)
  app.post('/api/ai/proposal', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleProposalRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/report', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleReportRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/creative', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleCreativeRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/lead-score', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleLeadScoreRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/call-script', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleCallScriptRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/call-study', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleCallStudyRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  // Protected Area Lead Search
  app.post('/api/leads/search', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleLeadSearchRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  // Protected Automated Team Invite Email Endpoints
  app.get('/api/team/invite-status', requireAuthenticatedCaller, (_req, res) => {
    res.status(200).json(getTeamInviteProviderStatus());
  });

  app.post('/api/team/send-invite', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleSendTeamInviteRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  // Protected Owner Phone Push Notification Endpoints
  app.get('/api/owner-notes/push-status', requireAuthenticatedCaller, (_req, res) => {
    res.status(200).json(getOwnerPushProviderStatus());
  });

  app.post('/api/owner-notes/push', requireAuthenticatedCaller, async (req, res) => {
    const result = await handleOwnerPushRequest(req.body, getClientIp(req));
    res.status(result.status).json(result.body);
  });

  return app;
}
