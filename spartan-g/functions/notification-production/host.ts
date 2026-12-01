import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { createFirebaseNotificationRuntime, createFirebasePushStore } from '../notification-preparation/runtime';
import { createProductionFcmSender } from '../notification-staging/fcm-transport';
import { createProductionControl } from './control';
import { CREDENTIAL_VARIABLE, PROJECT, validateCredential, validateHost, type Target, type HostContext } from './policy';
export function productionRuntime(env: Record<string, string | undefined>, context: HostContext, target: Target, hostname?: string, signal?: AbortSignal) {
  validateHost(env, context, target, hostname);
  const credential = validateCredential(JSON.parse(env[CREDENTIAL_VARIABLE] ?? 'null'));
  const existing = getApps().find(a => a.name === 'spartan-notifications-production');
  if (existing && (existing.options.projectId !== PROJECT || (existing.options.credential as any)?.clientEmail !== undefined
    && (existing.options.credential as any).clientEmail !== credential.client_email)) throw Error('Production notification app mismatch');
  const app = existing ?? initializeApp({ projectId: PROJECT, credential: cert(credential as any) }, 'spartan-notifications-production');
  const db = getFirestore(app, '(default)'), store = createFirebasePushStore(db, true), control = createProductionControl(store);
  const allow = async (uid: string) => env.NOTIFICATIONS_PRODUCTION_ENABLED === 'true' && await control.allow(uid);
  const delivery = createProductionFcmSender({ project: PROJECT, store, reserveAttempt: control.reserveAttempt, allow,
    async getAccessToken() { if (!app.options.credential) throw Error('Production credential unavailable'); return (await app.options.credential.getAccessToken()).access_token; } });
  // Disabled API permits only capability-scoped logout cleanup. Sends still
  // require the environment switch AND exact durable, unexpired pilot control.
  const runtime = createFirebaseNotificationRuntime({ enabled: true, project: PROJECT, db, auth: getAuth(app), messaging: getMessaging(app),
    policy: { allow, permitSend: allow }, delivery, signal, metadataOnly: true });
  return { runtime, store, control, db, app };
}
