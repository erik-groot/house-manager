import * as webpush from 'web-push';
import { db, kvGet, kvSet } from './db.ts';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  badge?: number;
}

function ensureVapid(): { publicKey: string; privateKey: string } {
  const pub = process.env.VAPID_PUBLIC_KEY ?? kvGet('vapid_public');
  const priv = process.env.VAPID_PRIVATE_KEY ?? kvGet('vapid_private');
  if (pub && priv) return { publicKey: pub, privateKey: priv };
  const keys = webpush.generateVAPIDKeys();
  kvSet('vapid_public', keys.publicKey);
  kvSet('vapid_private', keys.privateKey);
  return keys;
}

const vapid = ensureVapid();
webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:thuis@example.com', vapid.publicKey, vapid.privateKey);

export const vapidPublicKey = vapid.publicKey;

interface SubRow {
  endpoint: string;
  member_id: string;
  keys: string;
}

export function saveSubscription(memberId: string, sub: { endpoint: string; keys: unknown }, userAgent?: string) {
  db.prepare(
    `insert into push_subscriptions (endpoint, member_id, keys, created_at, user_agent) values (?, ?, ?, ?, ?)
     on conflict(endpoint) do update set member_id = excluded.member_id, keys = excluded.keys`,
  ).run(sub.endpoint, memberId, JSON.stringify(sub.keys), new Date().toISOString(), userAgent ?? null);
}

export function removeSubscription(endpoint: string) {
  db.prepare('delete from push_subscriptions where endpoint = ?').run(endpoint);
}

export function membersWithSubscriptions(): Set<string> {
  const rows = db.prepare('select distinct member_id from push_subscriptions').all() as { member_id: string }[];
  return new Set(rows.map((r) => r.member_id));
}

export function subscriptionCount(memberId: string): number {
  const r = db.prepare('select count(*) n from push_subscriptions where member_id = ?').get(memberId) as { n: number };
  return r.n;
}

export async function sendToMember(memberId: string, payload: PushPayload): Promise<number> {
  const subs = db.prepare('select * from push_subscriptions where member_id = ?').all(memberId) as SubRow[];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: JSON.parse(s.keys) }, JSON.stringify(payload), {
          TTL: 60 * 60 * 12,
          urgency: 'normal',
        });
        sent++;
      } catch (err: any) {
        const code = err?.statusCode;
        if (code === 404 || code === 410) removeSubscription(s.endpoint);
        else console.warn('[push] versturen mislukt', code, err?.body ?? err?.message);
      }
    }),
  );
  return sent;
}
