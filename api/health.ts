import { getHealthResult, type ServerlessRequest, type ServerlessResponse } from './_lib/aiHandlers.ts';

export default function handler(req: ServerlessRequest, res: ServerlessResponse): void {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const result = getHealthResult();
  res.status(result.status).json(result.body);
}
