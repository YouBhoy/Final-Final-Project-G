import { createHash, createHmac } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import type { Capability, Environment } from './identity';
const HOST = 'sts.us-east-1.amazonaws.com', BODY = 'Action=GetCallerIdentity&Version=2011-06-15';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const hmac = (key: string | Buffer, value: string) => createHmac('sha256', key).update(value).digest();

/** One read-only STS request. No credential endpoint, Google call, SDK, retry or log. */
export async function probeAwsIdentity(env: Environment, external: AbortSignal, request: typeof httpsRequest = httpsRequest, now = Date.now): Promise<Capability> {
  const key = env.AWS_ACCESS_KEY_ID, secret = env.AWS_SECRET_ACCESS_KEY, token = env.AWS_SESSION_TOKEN;
  if (!key || !secret || !token || !/^[A-Z0-9]{16,128}$/.test(key) || secret.length < 16 || secret.length > 256
    || !/^[\x21-\x7e]+$/.test(secret) || token.length < 16 || token.length > 8192 || !/^[\x21-\x7e]+$/.test(token)) return 'credentials-unavailable';
  if (external.aborted) return 'verification-unconfirmed';
  const timestamp = new Date(now()).toISOString().replace(/[:-]|\.\d{3}/g, ''), day = timestamp.slice(0, 8), scope = day + '/us-east-1/sts/aws4_request';
  const headers = 'content-type:application/x-www-form-urlencoded\nhost:' + HOST + '\nx-amz-date:' + timestamp + '\nx-amz-security-token:' + token + '\n';
  const signed = 'content-type;host;x-amz-date;x-amz-security-token';
  const canonical = 'POST\n/\n\n' + headers + '\n' + signed + '\n' + digest(BODY);
  const signingKey = hmac(hmac(hmac(hmac('AWS4' + secret, day), 'us-east-1'), 'sts'), 'aws4_request');
  const signature = hmac(signingKey, 'AWS4-HMAC-SHA256\n' + timestamp + '\n' + scope + '\n' + digest(canonical)).toString('hex');
  const controller = new AbortController(), abort = () => controller.abort(), timer = setTimeout(abort, 3000);
  external.addEventListener('abort', abort, { once: true }); if (external.aborted) abort();
  try {
    return await new Promise<Capability>(resolve => {
      let done = false, req: ReturnType<typeof httpsRequest> | undefined;
      const finish = (value: Capability) => { if (done) return; done = true; controller.signal.removeEventListener('abort', cancel); resolve(value); };
      const cancel = () => { finish('verification-unconfirmed'); req?.destroy(); };
      controller.signal.addEventListener('abort', cancel, { once: true });
      if (controller.signal.aborted) { cancel(); return; }
      try {
        req = request({ protocol: 'https:', hostname: HOST, port: 443, path: '/', method: 'POST', agent: false, rejectUnauthorized: true, minVersion: 'TLSv1.2', signal: controller.signal,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Host: HOST, 'X-Amz-Date': timestamp, 'X-Amz-Security-Token': token,
            'Content-Length': Buffer.byteLength(BODY), Authorization: `AWS4-HMAC-SHA256 Credential=${key}/${scope}, SignedHeaders=${signed}, Signature=${signature}` } }, res => {
          const chunks: Buffer[] = []; let size = 0;
          res.on('data', (chunk: Buffer) => { size += chunk.length; if (size > 16384) { finish('verification-unconfirmed'); res.destroy(); req?.destroy(); } else chunks.push(chunk); });
          res.once('error', () => finish('verification-unconfirmed')); res.once('aborted', () => finish('verification-unconfirmed'));
          res.once('end', () => {
            const xml = Buffer.concat(chunks).toString('utf8');
            // Identity values remain ephemeral; only this capability enum escapes.
            const accounts = [...xml.matchAll(/<Account>([0-9]{12})<\/Account>/g)], arns = [...xml.matchAll(/<Arn>(arn:aws:sts::([0-9]{12}):assumed-role\/[A-Za-z0-9+=,.@_-]{1,64}\/[A-Za-z0-9+=,.@_-]{1,64})<\/Arn>/g)];
            finish(res.statusCode === 200 && !/<!DOCTYPE|<!ENTITY/i.test(xml) && xml.includes('<GetCallerIdentityResponse')
              && xml.includes('<GetCallerIdentityResult>') && accounts.length === 1 && arns.length === 1 && accounts[0][1] === arns[0][2]
              ? 'temporary-identity-verified' : 'verification-unconfirmed');
          });
        });
        req.once('error', () => finish('verification-unconfirmed'));
        if (controller.signal.aborted) cancel(); else req.end(BODY);
      } catch { finish('verification-unconfirmed'); req?.destroy(); }
    });
  } catch { return 'verification-unconfirmed'; }
  finally { clearTimeout(timer); external.removeEventListener('abort', abort); }
}
