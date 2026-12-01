import { FieldPath, Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { App } from 'firebase-admin/app';
import { PROJECT } from './policy';
import { validateEvent, type Stamp, type Cursor, type MessageEvent } from './outbox';
export function createProductionOutboxReader(db: Firestore, app: App) {
  if (app.options.projectId !== PROJECT || db !== getFirestore(app, '(default)') || db.databaseId !== '(default)') throw Error('Production outbox database mismatch');
  const stamp = (s: Timestamp): Stamp => ({ seconds: s.seconds, nanoseconds: s.nanoseconds });
  return {
    async serverTime() { return stamp((await db.collection('notification_outbox').limit(1).select('createdAt').get()).readTime); },
    async page(conversationId: string, from: number, until: Stamp, after: Cursor | null, limit: number) {
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(conversationId) || !Number.isSafeInteger(from) || !Number.isInteger(limit) || limit < 1 || limit > 20) throw Error('Invalid production outbox query');
      let q = db.collection('notification_outbox').where('conversationId', '==', conversationId)
        .where('createdAt', '>=', Timestamp.fromMillis(from)).where('createdAt', '<', new Timestamp(until.seconds, until.nanoseconds))
        .orderBy('createdAt').orderBy(FieldPath.documentId()).select('schemaVersion', 'kind', 'messageId', 'conversationId', 'senderId', 'createdAt').limit(limit);
      if (after) q = q.startAfter(new Timestamp(after.createdAt.seconds, after.createdAt.nanoseconds), after.id);
      return (await q.get()).docs.map(doc => { const row = doc.data(); if (!(row.createdAt instanceof Timestamp)) throw Error('Server timestamp required');
        const result = { ...row, id: doc.id, createdAt: stamp(row.createdAt) } as MessageEvent; validateEvent(result); return result; });
    },
    async pending(pilotId: string) {
      if (!/^[A-Za-z0-9_-]{16,96}$/.test(pilotId)) throw Error('Invalid pilot');
      const q = await db.collection('notification_rate_limits').where('project', '==', PROJECT).where('pilotId', '==', pilotId)
        .where('state', '==', 'pending').orderBy('createdAt').orderBy(FieldPath.documentId()).limit(1).select().get();
      return q.empty ? null : q.docs[0].ref.path;
    },
  };
}
