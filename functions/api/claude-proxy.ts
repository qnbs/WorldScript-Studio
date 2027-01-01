// QNBS-v3: Cloudflare Pages entrypoint uses CF-Connecting-IP exclusively (missing falls back to 'unknown', never X-Forwarded-For).
import { handleClaudeProxyRequest } from '../../api/_shared/claudeProxyCore';

interface CloudflarePagesContext {
  request: Request;
}

export function onRequest(context: CloudflarePagesContext): Promise<Response> {
  return handleClaudeProxyRequest(context.request, { clientIpSource: 'cf-connecting-ip' });
}
