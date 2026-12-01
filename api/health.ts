import type { ServerResponse } from 'node:http';
import {
  dispatchVercelRequest,
  handleHealth,
  type VercelNodeRequest,
} from '../lib/geminiHandlers.ts';

export default async function handler(req: VercelNodeRequest, res: ServerResponse): Promise<void> {
  await dispatchVercelRequest(req, res, 'GET', '/api/health', (_body, reqPath) =>
    handleHealth(reqPath)
  );
}
