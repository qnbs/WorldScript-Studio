// QNBS-v3: Vercel Edge entrypoint uses Vercel-overwritten X-Forwarded-For (Trusted Proxy is Enterprise-only).
import { handleClaudeProxyRequest } from './_shared/claudeProxyCore';

export const config = { runtime: 'edge' };

export default function handler(request: Request): Promise<Response> {
  return handleClaudeProxyRequest(request, { clientIpSource: 'x-forwarded-for' });
}
