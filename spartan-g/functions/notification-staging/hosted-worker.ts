import { validateHost, type HostContext, type HostTarget } from './isolation';

type Environment = Record<string, string | undefined>;
type Prepared = { enabled: false } | { enabled: true; discover(signal?: AbortSignal): Promise<string>; runOne(): Promise<string> };
/** Separate capture/delivery invocations keep the existing bounded operations
 * apart. Only provider-scheduled templates may install this adapter; no public
 * client endpoint accepts events, recipients, tokens or send instructions. */
export function createHostedOutboxWorker(ports: {
  approved: boolean; mode: 'capture' | 'deliver'; environment(): Environment;
  target?: HostTarget;
  prepare(env: Environment, context: HostContext): Prepared;
}) {
  return async (_request: Request, context: HostContext): Promise<Response> => {
    const respond = (status: number) => Response.json({ notificationWorker: status === 200 ? 'completed' : 'disabled-or-review-required' }, {
      status, headers: { 'Cache-Control': 'no-store' },
    });
    try {
      const env = ports.environment(); validateHost(env, context, undefined, ports.target);
      if (!ports.approved || env.NOTIFICATIONS_STAGING_ENABLED !== 'true' || env.NOTIFICATIONS_MESSAGE_DISCOVERY_ENABLED !== 'true') return respond(503);
      const worker = ports.prepare(env, context); if (!worker.enabled) return respond(503);
      const result = ports.mode === 'capture' ? await worker.discover(AbortSignal.timeout(12000)) : await worker.runOne();
      return respond(['captured', 'complete', 'idle', 'not-acquired'].includes(result) ? 200 : 503);
    } catch { return respond(503); }
  };
}
