import { createHostedNotificationApi } from '../hosted-api';
import { HOSTED_API_APPROVED } from '../hosted-release';
import { stagingRuntime } from '../host';

export const config = { path: '/api/notifications/:operation' } as const;
export default createHostedNotificationApi({ approved: HOSTED_API_APPROVED, environment: () => process.env,
  runtime: (env, context, hostname, signal) => stagingRuntime(env, context, hostname, signal).runtime,
});
