import { createHostedOutboxWorker } from '../../hosted-worker';
import { composeNetlifyMessages } from '../../netlify-message-preparation';
import { PILOT_TARGET } from '../../isolation';
export const config = { schedule: '* * * * *' } as const;
export default createHostedOutboxWorker({ approved: true, mode: 'deliver', target: PILOT_TARGET, environment: () => process.env,
  prepare: (env, context) => composeNetlifyMessages(env, context, PILOT_TARGET),
});
