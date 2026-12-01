import { readJson } from '../notification-staging/hosted-api';
import { validateHost, type Target, type HostContext } from './policy';
type Environment = Record<string, string | undefined>;
type Runtime = { handle(request: { method: string; path: string; authorization?: string; body: unknown }): Promise<{ status: number; body: unknown }> };
const reply = (status: number, error?: string) => Response.json(error ? { error } : {}, { status,
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
export function createProductionApi(ports: {
  approved: boolean; target: Target | null; environment(): Environment;
  runtime(env: Environment, context: HostContext, target: Target, hostname: string, signal: AbortSignal): Runtime;
  deadlineMs?: number;
}) {
  const deadline = ports.deadlineMs ?? 20000;
  if (!Number.isInteger(deadline) || deadline < 1 || deadline > 20000) throw Error('Invalid API deadline');
  return async (request: Request, context: HostContext) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController(), stop = () => controller.abort();
    try {
      // Source approval/target binding precedes even reading credential-bearing env.
      if (!ports.approved || !ports.target) return reply(503, 'notification-backend-disabled');
      const env = ports.environment(), hostname = new URL(request.url).hostname;
      validateHost(env, context, ports.target, hostname);
      if (request.method !== 'POST') return reply(405);
      const operation = new URL(request.url).pathname.match(/^\/api\/notifications\/(begin|complete|revoke|preferences|resolve)$/)?.[1];
      if (!operation) return reply(404);
      if (env.NOTIFICATIONS_PRODUCTION_ENABLED !== 'true' && operation !== 'revoke') return reply(503, 'notification-backend-disabled');
      if (request.headers.has('origin')) return reply(403);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) return reply(415);
      const authorization = request.headers.get('authorization') ?? undefined;
      if (operation !== 'revoke' && !/^Bearer [A-Za-z0-9._-]{20,8192}$/.test(authorization ?? '')) return reply(401);
      if (request.signal.aborted) return reply(503);
      request.signal.addEventListener('abort', stop, { once: true });
      const expired = new Promise<Response>(resolve => { timer = setTimeout(() => { stop(); resolve(reply(503, 'notification-request-stopped')); }, deadline); });
      return await Promise.race([expired, (async () => {
        let body: unknown; try { body = await readJson(request, controller.signal); } catch { return reply(controller.signal.aborted ? 503 : 400); }
        if (controller.signal.aborted) return reply(503);
        const runtime = ports.runtime(env, context, ports.target!, hostname, controller.signal);
        const result = await runtime.handle({ method: 'POST', path: operation, authorization, body });
        return controller.signal.aborted ? reply(503) : Response.json(result.body, { status: result.status,
          headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
      })()]);
    } catch { return reply(503, 'notification-service-unavailable'); }
    finally { clearTimeout(timer); stop(); request.signal.removeEventListener('abort', stop); }
  };
}
