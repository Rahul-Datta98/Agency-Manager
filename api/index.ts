import { createApiApp } from '../server/app.ts';

// Vercel Serverless entry point: exports the Express app directly without calling app.listen()
const app = createApiApp();

export default app;
