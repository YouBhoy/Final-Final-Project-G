// Local candidate only. Publishing/enabling still requires separate approval.
import { createHostedNotificationApi } from '../../hosted-api';
import { stagingRuntime } from '../../host';
import { PILOT_TARGET } from '../../isolation';
export const config = { path: '/api/notifications/:operation' } as const;
export default createHostedNotificationApi({ approved: true, target: PILOT_TARGET, environment: () => process.env,
  runtime: (env, context, hostname, signal) => stagingRuntime(env, context, hostname, signal, PILOT_TARGET).runtime,
});
