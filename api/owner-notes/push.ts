import type { ServerlessRequest, ServerlessResponse } from '../_lib/aiHandlers.ts';
import { checkGeneralApiRateLimit, getSecurityHeaders } from '../_lib/securityAuth.ts';
import { handleOwnerPushRequest } from '../_lib/ownerPush.ts';

export default async function handler(req: ServerlessRequest, res: ServerlessResponse): Promise<void> {
  const sec = getSecurityHeaders(process.env.NODE_ENV === 'production');
  for (const [k, v] of Object.entries(sec)) {
    res.setHeader?.(k, v);
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const ip =
    (typeof req.headers?.['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0]
      : undefined) ||
    req.socket?.remoteAddress ||
    'unknown';
  const rl = checkGeneralApiRateLimit(ip);
  for (const [k, v] of Object.entries(rl.headers)) {
    res.setHeader?.(k, v);
  }
  if (!rl.allowed) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
    return;
  }
  const result = await handleOwnerPushRequest(req.body, ip);
  res.status(result.status).json(result.body);
}
