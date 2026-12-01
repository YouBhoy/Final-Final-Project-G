/** Public identity constants only. Safe for the immutable, credential-free disabled release. */
export const PROJECT = 'spartan-g-assessment-staging' as const;
export const SITE_ID = '7ce43b26-cd3c-4f27-a9d3-ffe26f25bdbb';
export const HOST = 'spartang-notifications-staging.netlify.app';
export type HostTarget = Readonly<{ siteId: string; hostname: string }>;
export const PILOT_TARGET: HostTarget = Object.freeze({ siteId: '5c733134-542b-4713-a3d9-d8f41394b03a', hostname: 'spartang-notification-api-staging.netlify.app' });
export type HostContext = { site: { id?: string }; deploy: { context: string; published: boolean } };
export function validateHost(env: Record<string, string | undefined>, context: HostContext, hostname?: string, target?: HostTarget) {
  if (target && (target.siteId !== PILOT_TARGET.siteId || target.hostname !== PILOT_TARGET.hostname)) throw Error('Unreviewed notification target');
  const siteId = target?.siteId ?? SITE_ID, host = target?.hostname ?? HOST;
  if (context.deploy?.context !== 'production' || context.deploy.published !== true
    || env.NOTIFICATION_PROJECT_ID !== PROJECT || env.NOTIFICATION_DATABASE !== '(default)'
    || env.NOTIFICATION_SITE_ID !== siteId || context.site.id !== siteId
    || env.NOTIFICATION_ALLOWED_HOST !== host || (hostname !== undefined && hostname !== host)) throw Error('Notification staging isolation rejected');
}
