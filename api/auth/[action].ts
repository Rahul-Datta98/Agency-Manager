import type { IncomingMessage, ServerResponse } from 'http';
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
} from '../_lib/securityAuth.ts';

interface VercelReq extends IncomingMessage {
  query?: Record<string, string | string[]>;
  body?: unknown;
}

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => this;
}

export default function handler(req: VercelReq, res: VercelRes) {
  const secHeaders = getSecurityHeaders(process.env.NODE_ENV === 'production');
  for (const [k, v] of Object.entries(secHeaders)) {
    res.setHeader(k, v);
  }

  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0])?.trim() ||
    req.socket?.remoteAddress ||
    'unknown';

  const rawAction = req.query?.action;
  const action = Array.isArray(rawAction) ? rawAction[0] : rawAction || '';

  if (!(req.method === 'GET' && (action === 'status' || action === 'verify'))) {
    const rl = checkGeneralApiRateLimit(ip);
    for (const [k, v] of Object.entries(rl.headers)) {
      res.setHeader(k, v);
    }
    if (!rl.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
      return;
    }
  }

  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;

  let result;
  if (action === 'status' && req.method === 'GET') {
    result = handleAuthStatus();
  } else if (action === 'admin-setup' && req.method === 'POST') {
    result = handleAdminSetup(req.body, ip);
  } else if (action === 'admin-login' && req.method === 'POST') {
    result = handleAdminLogin(req.body, ip);
  } else if (action === 'verify' && req.method === 'GET') {
    result = handleAdminVerify(authHeader);
  } else if (action === 'security-audit' && req.method === 'GET') {
    result = handleSecurityAudit(authHeader);
  } else if (action === 'logout' && req.method === 'POST') {
    result = handleAdminLogout(authHeader, ip);
  } else if (action === 'revoke-all' && req.method === 'POST') {
    result = handleRevokeAllSessions(authHeader, ip);
  } else if (action === 'change-password' && req.method === 'POST') {
    result = handleAdminChangePassword(authHeader, req.body, ip);
  } else {
    res.status(404).json({ error: 'Auth endpoint not found.' });
    return;
  }

  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
  }
  res.status(result.status).json(result.body);
}
