import type { ServerResponse } from 'node:http';
import {
  dispatchVercelRequest,
  handleStoryboardGenerate,
  type VercelNodeRequest,
} from '../../lib/geminiHandlers.ts';

export default async function handler(req: VercelNodeRequest, res: ServerResponse): Promise<void> {
  await dispatchVercelRequest(
    req,
    res,
    'POST',
    '/api/storyboard/generate',
    handleStoryboardGenerate
  );
}
