import { createProductionApi } from '../api';
import { productionRuntime } from '../host';
import { RELEASE } from '../policy';
export const config = { path: '/api/notifications/:operation' } as const;
export default createProductionApi({ approved: RELEASE.approved,
  target: RELEASE.siteId ? { siteId: RELEASE.siteId, hostname: RELEASE.hostname } : null, environment: () => process.env,
  runtime: (env, context, target, hostname, signal) => productionRuntime(env, context, target, hostname, signal).runtime });
