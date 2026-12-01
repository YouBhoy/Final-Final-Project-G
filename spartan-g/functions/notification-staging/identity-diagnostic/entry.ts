import { createIdentityDiagnostic, type DiagnosticContext } from './identity';
import { probeAwsIdentity } from './aws-probe';
// Free supports per-IP/domain rules, not Enterprise-only domain-wide aggregation.
export const config = { path: ['/api/notification-identity', '/api/notifications/:operation'] as `/${string}`[],
  rateLimit: { windowLimit: 1, windowSize: 60, aggregateBy: ['ip', 'domain'] as ('ip' | 'domain')[] } };
const diagnostic = createIdentityDiagnostic({ now: Date.now, probe: probeAwsIdentity });
export default (request: Request, context: DiagnosticContext) => diagnostic(request, context, process.env);
