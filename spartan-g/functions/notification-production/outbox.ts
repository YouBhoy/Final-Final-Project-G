import { createHash, randomUUID } from 'node:crypto';
import type { PushStore } from '../../services/student-support/notification-runtime';
import { messageOutboxId } from '../../packages/shared-services/src/notifications/message-outbox';
import { createProductionControl } from './control';
import { PROJECT } from './policy';
export type Stamp = { seconds: number; nanoseconds: number };
export type Cursor = { id: string; createdAt: Stamp };
export type MessageEvent = Cursor & { schemaVersion: 1; kind: 'message.created'; messageId: string; conversationId: string; senderId: string };
const hash = (v: string) => createHash('sha256').update(v).digest('hex');
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const stamp = (v: Stamp) => !!v && Number.isSafeInteger(v.seconds) && v.seconds >= 0 && Number.isInteger(v.nanoseconds) && v.nanoseconds >= 0 && v.nanoseconds < 1e9;
const compare = (a: Cursor, b: Cursor) => a.createdAt.seconds - b.createdAt.seconds || a.createdAt.nanoseconds - b.createdAt.nanoseconds || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const millis = (s: Stamp) => s.seconds * 1000 + Math.floor(s.nanoseconds / 1e6);
export const workPath = (eventId: string) => 'notification_rate_limits/production_message_' + hash(PROJECT + ':' + eventId);
export function validateEvent(row: MessageEvent) {
  if (!row || Object.keys(row).sort().join(',') !== 'conversationId,createdAt,id,kind,messageId,schemaVersion,senderId'
    || row.schemaVersion !== 1 || row.kind !== 'message.created' || !id(row.messageId) || row.id !== messageOutboxId(row.messageId)
    || !id(row.conversationId) || !id(row.senderId) || !stamp(row.createdAt)) throw Error('Immutable production event rejected');
}
/** Retained atomic outbox only. No snapshot-window fallback or arbitrary event endpoint.
 * Interrupted intake/processing is quarantined, never silently leased and resent. */
export function createProductionMessageWorker(ports: {
  enabled: boolean; project: typeof PROJECT; store: PushStore; now(): number; nonce?(): string;
  source: {
    serverTime(): Promise<Stamp>;
    page(conversationId: string, from: number, until: Stamp, after: Cursor | null, limit: number): Promise<MessageEvent[]>;
    pending(pilotId: string): Promise<string | null>;
  };
  runtime(signal: AbortSignal): { messageCreated(messageId: string): Promise<string[]>; deliver(eventId: string): Promise<string[]> };
}) {
  if (ports.project !== PROJECT) throw Error('Production message project rejected');
  const policy = createProductionControl(ports.store, ports.now), nonce = ports.nonce ?? randomUUID;
  const fingerprint = (r: MessageEvent) => hash(JSON.stringify([r.id, r.messageId, r.conversationId, r.senderId, r.createdAt.seconds, r.createdAt.nanoseconds]));
  async function scope() { if (!ports.enabled) return null; return policy.current(); }
  return {
    async capture(signal?: AbortSignal) {
      const initial = await scope(); if (!initial || initial.visibleRemaining < 1) return 'disabled';
      const statePath = 'notification_rate_limits/production_capture_' + hash(initial.pilotId);
      const lease = nonce(), started = ports.now();
      const previous = await ports.store.transaction(async tx => {
        const row = await tx.get(statePath);
        if (row && (row.project !== PROJECT || row.pilotId !== initial.pilotId || row.conversationId !== initial.conversationId || row.studentUid !== initial.studentUid || row.phase !== 'idle')) return false;
        tx.set(statePath, { ...row, project: PROJECT, pilotId: initial.pilotId, studentUid: initial.studentUid, conversationId: initial.conversationId, phase: 'capturing', lease, startedAt: started }); return row;
      });
      if (previous === false) return 'review-required';
      async function live() {
        const current = await scope();
        if (signal?.aborted || ports.now() - started >= 12000 || !current || current.pilotId !== initial!.pilotId
          || current.studentUid !== initial!.studentUid || current.conversationId !== initial!.conversationId) throw Error('Intake stopped');
      }
      async function checkpoint(patch: Record<string, unknown>) {
        await ports.store.transaction(async tx => { const row = await tx.get(statePath);
          if (row?.phase !== 'capturing' || row.lease !== lease) throw Error('Intake ownership changed');
          tx.set(statePath, { ...row, ...patch });
        });
      }
      try {
        await live(); const until = await ports.source.serverTime(); if (!stamp(until)) throw Error('Invalid server watermark');
        let cursor: Cursor | null = previous?.cursor ?? null;
        if (cursor && (!/^message_[A-Za-z0-9_-]{1,128}$/.test(cursor.id) || !stamp(cursor.createdAt))) throw Error('Invalid intake checkpoint');
        for (let page = 0; page < 2; page++) {
          await live(); const rows = await ports.source.page(initial.conversationId, initial.startedAt, until, cursor, 20);
          if (!Array.isArray(rows) || rows.length > 20) throw Error('Unbounded event page');
          for (const row of rows) {
            validateEvent(row);
            if (row.conversationId !== initial.conversationId || millis(row.createdAt) < initial.startedAt
              || row.createdAt.seconds > until.seconds || row.createdAt.seconds === until.seconds && row.createdAt.nanoseconds >= until.nanoseconds
              || cursor && compare(row, cursor) <= 0) throw Error('Outbox order or scope rejected');
            await live();
            const digest = fingerprint(row);
            await ports.store.transaction(async tx => {
              const path = workPath(row.id), prior = await tx.get(path);
              if (prior && (prior.project !== PROJECT || prior.fingerprint !== digest)) throw Error('Outbox evidence changed');
              if (!prior) tx.set(path, { project: PROJECT, pilotId: initial.pilotId, studentUid: initial.studentUid,
                conversationId: initial.conversationId, event: row, fingerprint: digest, state: 'pending', createdAt: ports.now() });
            });
            // Advance only after the durable work record exists. Restarts replay
            // deterministic records; no old event is re-dated or silently expired.
            cursor = { id: row.id, createdAt: row.createdAt };
            await checkpoint({ cursor });
          }
          if (rows.length < 20) break;
        }
        await checkpoint({ phase: 'idle', finishedAt: ports.now() }); return 'captured';
      } catch { await checkpoint({ phase: 'review-required', finishedAt: ports.now() }); return 'review-required'; }
    },
    async deliverOne() {
      const initial = await scope(); if (!initial || initial.visibleRemaining < 1) return 'disabled';
      const path = await ports.source.pending(initial.pilotId); if (!path) return 'idle';
      if (!/^notification_rate_limits\/production_message_[a-f0-9]{64}$/.test(path)) throw Error('Unexpected work path');
      const selectedPath: string = path;
      const lease = nonce();
      const work = await ports.store.transaction(async tx => {
        const row = await tx.get(path);
        if (!row || row.project !== PROJECT || row.pilotId !== initial.pilotId || row.conversationId !== initial.conversationId
          || row.studentUid !== initial.studentUid || row.state !== 'pending') return null;
        validateEvent(row.event);
        if (row.fingerprint !== fingerprint(row.event)) throw Error('Invalid work fingerprint');
        tx.set(path, { ...row, state: 'processing', lease, startedAt: ports.now() }); return row;
      });
      if (!work) return 'not-acquired';
      const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
      async function finish(state: string) { await ports.store.transaction(async tx => {
        const row = await tx.get(selectedPath); if (row?.state !== 'processing' || row.lease !== lease) throw Error('Work ownership changed');
        tx.set(selectedPath, { ...row, state, finishedAt: ports.now() });
      }); }
      try {
        await Promise.race([(async () => {
          const current = await scope();
          if (!current || current.pilotId !== initial.pilotId || current.conversationId !== initial.conversationId || current.studentUid !== initial.studentUid) throw Error('Worker stopped');
          const message = await ports.store.get('messages/' + work.event.messageId);
          const conversation = await ports.store.get('conversations/' + initial.conversationId);
          // Canonical backend rechecks facilitator role, active Auth/users,
          // recipient membership, token generation and preferences before send.
          if (!message || message.senderId !== work.event.senderId || message.conversationId !== initial.conversationId
            || !Array.isArray(conversation?.participantIds) || conversation.participantIds.length !== 2
            || !conversation.participantIds.includes(initial.studentUid) || !conversation.participantIds.includes(message.senderId)) return;
          const runtime = ports.runtime(controller.signal);
          const events = await runtime.messageCreated(work.event.messageId);
          for (const event of events) {
            if (controller.signal.aborted || !await policy.allow(initial.studentUid)) throw Error('Delivery stopped');
            const results = await runtime.deliver(event);
            if (results.includes('unavailable')) throw Error('Ambiguous delivery requires review');
          }
        })(), new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('Worker deadline')); }, 12000); })]);
        await finish('complete'); return 'complete';
      } catch { controller.abort(); await finish('review-required'); return 'review-required'; }
      finally { clearTimeout(timer); controller.abort(); }
    },
  };
}
