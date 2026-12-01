import { validateHost, type HostContext, type HostTarget } from './isolation';

type Environment = Record<string, string | undefined>;
type Runtime = { handle(request: { method: string; path: string; authorization?: string; body: unknown }): Promise<{ status: number; body: unknown }> };
const reply = (status: number, error?: string) => Response.json(error ? { error } : {}, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

/** Server entry adapter, never an event-ingest/send endpoint. Approval is a source
 * decision supplied by the entry, not an environment flag or request value. */
export function createHostedNotificationApi(ports: {
  approved: boolean; environment(): Environment;
  target?: HostTarget;
  runtime(env: Environment, context: HostContext, hostname: string, signal: AbortSignal): Runtime;
  deadlineMs?: number;
}) {
  const deadline = ports.deadlineMs ?? 20000;
  if (!Number.isSafeInteger(deadline) || deadline < 1 || deadline > 20000) throw Error('Invalid API deadline');
  return async (request: Request, context: HostContext): Promise<Response> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController(), stop = () => controller.abort();
    try {
      const env = ports.environment(), hostname = new URL(request.url).hostname;
      validateHost(env, context, hostname, ports.target);
      if (request.method !== 'POST') return reply(405);
      const operation = new URL(request.url).pathname.match(/^\/api\/notifications\/(begin|complete|revoke|preferences|resolve)$/)?.[1];
      if (!operation) return reply(404);
      if (!ports.approved || (env.NOTIFICATIONS_STAGING_ENABLED !== 'true' && operation !== 'revoke')) return reply(503, 'notification-backend-disabled');
      // Native API only. Origin filtering supplements Firebase authentication.
      if (request.headers.has('origin')) return reply(403);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) return reply(415);
      const authorization = request.headers.get('authorization') ?? undefined;
      // Logout uses its existing binding-scoped revocation capability, not an
      // expired Firebase session. Every other operation requires Firebase auth.
      if (operation !== 'revoke' && !/^Bearer [A-Za-z0-9._-]{20,8192}$/.test(authorization ?? '')) return reply(401);
      if (request.signal.aborted) return reply(503, 'notification-request-stopped');
      request.signal.addEventListener('abort', stop, { once: true });
      const expired = new Promise<Response>(resolve => {
        timer = setTimeout(() => { controller.abort(); resolve(reply(503, 'notification-request-stopped')); }, deadline);
      });
      const run = async () => {
        let body: unknown;
        try { body = await readJson(request, controller.signal); } catch { return reply(controller.signal.aborted ? 503 : 400); }
        if (controller.signal.aborted) return reply(503);
        const runtime = ports.runtime(env, context, hostname, controller.signal);
        const result = await runtime.handle({ method: 'POST', path: operation, authorization, body });
        return controller.signal.aborted ? reply(503) : Response.json(result.body, { status: result.status,
          headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
      };
      return await Promise.race([run(), expired]);
    } catch { return reply(503, 'notification-service-unavailable'); }
    finally { clearTimeout(timer); controller.abort(); request.signal.removeEventListener('abort', stop); }
  };
}

export async function readJson(request: Request, signal: AbortSignal): Promise<unknown> {
  const reader = request.body?.getReader(); if (!reader) throw Error('Missing body');
  const cancel = () => { void reader.cancel().catch(() => {}); };
  const chunks: Uint8Array[] = []; let size = 0;
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength; if (size > 8192) throw Error('Body too large'); chunks.push(value);
    }
    if (signal.aborted) throw Error('Body stopped');
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('Object required');
    return body;
  } finally { signal.removeEventListener('abort', cancel); void reader.cancel().catch(() => {}); reader.releaseLock(); }
}
