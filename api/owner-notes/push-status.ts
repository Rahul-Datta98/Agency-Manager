import type { ServerlessRequest, ServerlessResponse } from '../_lib/aiHandlers.ts';
import { getSecurityHeaders } from '../_lib/securityAuth.ts';
import { getOwnerPushProviderStatus } from '../_lib/ownerPush.ts';

export default function handler(req: ServerlessRequest, res: ServerlessResponse): void {
  const sec = getSecurityHeaders(process.env.NODE_ENV === 'production');
  for (const [k, v] of Object.entries(sec)) {
    res.setHeader?.(k, v);
  }
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  res.status(200).json(getOwnerPushProviderStatus());
}
