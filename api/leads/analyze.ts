import {
  extractClientIp,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../_lib/aiHandlers';
import { handleLeadAnalyzeRequest } from '../_lib/leadAnalyzer';

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const result = await handleLeadAnalyzeRequest(req.body, extractClientIp(req));
  res.status(result.status).json(result.body);
}
