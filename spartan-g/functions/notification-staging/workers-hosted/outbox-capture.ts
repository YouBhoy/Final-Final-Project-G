// NOT in the release's configured functions directory. No schedule is installed.
import { createHostedOutboxWorker } from '../hosted-worker';
import { HOSTED_WORKERS_APPROVED } from '../hosted-release';
import { prepareNetlifyMessages } from '../netlify-message-preparation';
export const config = { schedule: '* * * * *' } as const;
export default createHostedOutboxWorker({ approved: HOSTED_WORKERS_APPROVED, mode: 'capture', environment: () => process.env, prepare: prepareNetlifyMessages });
