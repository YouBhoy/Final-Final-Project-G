import { createProductionMessageWorker } from './outbox';
import { createProductionOutboxReader } from './reader';
import { productionRuntime } from './host';
import { validateHost, type Target, type HostContext } from './policy';
export function createProductionWorker(ports: {
  approved: boolean; target: Target | null; mode: 'capture' | 'deliver'; environment(): Record<string, string | undefined>;
}) {
  return async (_request: Request, context: HostContext) => {
    const reply = (status: number) => Response.json({ notificationWorker: status === 200 ? 'completed' : 'disabled-or-review-required' },
      { status, headers: { 'Cache-Control': 'no-store' } });
    try {
      if (!ports.approved || !ports.target) return reply(503);
      const env = ports.environment(); validateHost(env, context, ports.target);
      if (env.NOTIFICATIONS_PRODUCTION_ENABLED !== 'true' || env.NOTIFICATIONS_MESSAGE_DISCOVERY_ENABLED !== 'true') return reply(503);
      const prepared = productionRuntime(env, context, ports.target);
      const worker = createProductionMessageWorker({ enabled: true, project: 'spartan-g-a2d80',
        store: prepared.store, now: Date.now, source: createProductionOutboxReader(prepared.db, prepared.app),
        runtime: signal => productionRuntime(env, context, ports.target!, undefined, signal).runtime });
      const result = ports.mode === 'capture' ? await worker.capture(AbortSignal.timeout(12000)) : await worker.deliverOne();
      return reply(['captured', 'complete', 'idle', 'not-acquired'].includes(result) ? 200 : 503);
    } catch { return reply(503); }
  };
}
