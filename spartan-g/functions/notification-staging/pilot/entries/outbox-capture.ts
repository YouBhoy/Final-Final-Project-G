// Netlify schedules are not public HTTP send endpoints. No schedule is deployed here.
import { createHostedOutboxWorker } from '../../hosted-worker';
import { composeNetlifyMessages } from '../../netlify-message-preparation';
import { PILOT_TARGET } from '../../isolation';
export const config = { schedule: '* * * * *' } as const;
export default createHostedOutboxWorker({ approved: true, mode: 'capture', target: PILOT_TARGET, environment: () => process.env,
  prepare: (env, context) => composeNetlifyMessages(env, context, PILOT_TARGET),
});
