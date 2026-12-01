/** Standalone diagnostic only. No imports from the notification pipeline or Firebase. */
export const SITE = '7ce43b26-cd3c-4f27-a9d3-ffe26f25bdbb';
export const ACCOUNT = '6ae11542f93b9a89ab79e3aa';
export const HOST = 'spartang-notifications-staging.netlify.app';
export type DiagnosticContext = { account: { id: string }; site: { id?: string }; deploy: { id: string; context: string; published: boolean } };
export type Environment = Record<string, string | undefined>;
export type Capability = 'temporary-identity-verified' | 'credentials-unavailable' | 'verification-unconfirmed';
const response = (status: number, diagnostic: string, capability?: Capability) => Response.json({
  diagnostic, ...(capability ? { awsCapability: capability } : {}), notificationDelivery: 'disabled',
  deviceRegistration: 'disabled', googleAuthentication: 'not-attempted', siteIdentityIsolation: 'unverified', keylessReady: false,
}, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" } });

export function createIdentityDiagnostic(ports: { now(): number; probe(env: Environment, signal: AbortSignal): Promise<Capability> }) {
  // At most one STS attempt in a warm runtime. Cold starts are NOT a global budget.
  let deployment: string | null = null, result: Promise<Capability> | null = null;
  return async (request: Request, context: DiagnosticContext, env: Environment) => {
    let url: URL; try { url = new URL(request.url); } catch { return response(503, 'unavailable'); }
    // Even stale enable flags and malformed requests cannot activate registration or sending.
    if (url.pathname.startsWith('/api/notifications/')) return response(request.method === 'POST' ? 503 : 405, 'notification-backend-disabled');
    if (url.pathname !== '/api/notification-identity') return response(404, 'unavailable');
    if (request.method !== 'GET') return response(405, 'unsupported-method');
    const now = ports.now(), start = Number(env.IDENTITY_DIAGNOSTIC_START_MS), end = Number(env.IDENTITY_DIAGNOSTIC_END_MS);
    if (url.origin !== 'https://' + HOST || url.search || url.hash || context?.account?.id !== ACCOUNT || context.site?.id !== SITE
      || context.deploy?.context !== 'production' || context.deploy.published !== true || !/^[A-Za-z0-9_-]{1,128}$/.test(context.deploy.id)
      || env.NOTIFICATION_PROJECT_ID !== 'spartan-g-assessment-staging' || env.NOTIFICATION_DATABASE !== '(default)'
      || env.NOTIFICATION_SITE_ID !== SITE || env.NOTIFICATION_ALLOWED_HOST !== HOST || env.NOTIFICATIONS_STAGING_ENABLED !== 'false'
      || !/^\d{13}$/.test(env.IDENTITY_DIAGNOSTIC_START_MS ?? '') || !/^\d{13}$/.test(env.IDENTITY_DIAGNOSTIC_END_MS ?? '')
      || !Number.isSafeInteger(now) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > now || end <= now
      || end <= start || end - start > 900000 || request.signal.aborted) return response(503, 'unavailable');
    if (deployment !== null && deployment !== context.deploy.id) return response(503, 'unavailable');
    deployment = context.deploy.id;
    if (!result) result = Promise.resolve().then(() => ports.probe(env, request.signal)).then(value =>
      ['temporary-identity-verified', 'credentials-unavailable', 'verification-unconfirmed'].includes(value) ? value : 'verification-unconfirmed' as const,
    () => 'verification-unconfirmed' as const);
    const capability = await result;
    // A valid AWS caller identity proves neither site isolation nor Google federation.
    return response(200, 'capability-only', capability);
  };
}
