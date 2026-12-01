import { createProductionWorker } from '../worker';
import { RELEASE } from '../policy';
// No schedule exported in this disabled candidate. Registration of a one-minute
// provider schedule requires an independently reviewed activation package.
export default createProductionWorker({ approved: RELEASE.approved, mode: 'capture',
  target: RELEASE.siteId ? { siteId: RELEASE.siteId, hostname: RELEASE.hostname } : null, environment: () => process.env });
