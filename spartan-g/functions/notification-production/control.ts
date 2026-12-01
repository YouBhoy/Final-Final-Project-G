import { createHash } from 'node:crypto';
import type { PushStore } from '../../services/student-support/notification-runtime';
import { PROJECT } from './policy';
export const CONTROL = 'notification_rate_limits/production_pilot_control';
export const recipientHash = (uid: string) => createHash('sha256').update(PROJECT + ':' + uid).digest('hex');
export function createProductionControl(store: PushStore, now = Date.now) {
  function valid(row: Record<string, any> | null, uid: string): row is Record<string, any> {
    return !!row && row.project === PROJECT && row.enabled === true && /^[A-Za-z0-9_-]{1,128}$/.test(uid)
      && Number.isSafeInteger(row.startedAt) && Number.isSafeInteger(row.expiresAt)
      && row.startedAt <= now() && now() < row.expiresAt && row.expiresAt > row.startedAt && row.expiresAt - row.startedAt <= 1800000
      && typeof row.conversationId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(row.conversationId)
      && typeof row.studentUid === 'string' && row.studentUid === uid
      && row.recipientHash === recipientHash(uid) && /^[A-Za-z0-9_-]{16,96}$/.test(row.pilotId)
      && Number.isSafeInteger(row.visibleRemaining) && row.visibleRemaining >= 0 && row.visibleRemaining <= 1
      && Number.isSafeInteger(row.proofRemaining) && row.proofRemaining >= 0 && row.proofRemaining <= 2;
  }
  return {
    async current() { const row = await store.get(CONTROL); return row && valid(row, row.studentUid) ? row : null; },
    async allow(uid: string) { return valid(await store.get(CONTROL), uid); },
    async reserveAttempt(uid: string, kind: 'proof' | 'visible', path: string) {
      if (!['proof', 'visible'].includes(kind) || !new RegExp('^notification_deliveries/attempt_' + kind + '_[A-Za-z0-9_-]{32,128}$').test(path)) return false;
      const field = kind === 'proof' ? 'proofRemaining' : 'visibleRemaining';
      return store.transaction(async tx => {
        const [row, prior] = await Promise.all([tx.get(CONTROL), tx.get(path)]);
        if (prior || !valid(row, uid) || row[field] <= 0) return false;
        tx.set(CONTROL, { ...row, [field]: row[field] - 1 });
        tx.set(path, { project: PROJECT, pilotId: row.pilotId, kind, recipientHash: recipientHash(uid),
          outcome: 'prepared', preparedAt: now(), expiresAt: now() + 30 * 86400000 });
        return true;
      });
    },
  };
}
