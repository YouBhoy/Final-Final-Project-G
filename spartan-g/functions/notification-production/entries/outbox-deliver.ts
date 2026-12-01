import { createProductionWorker } from '../worker';
import { RELEASE } from '../policy';
// Deliberately no public path or schedule.
export default createProductionWorker({ approved: RELEASE.approved, mode: 'deliver',
  target: RELEASE.siteId ? { siteId: RELEASE.siteId, hostname: RELEASE.hostname } : null, environment: () => process.env });
