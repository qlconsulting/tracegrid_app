import { createHmac, timingSafeEqual } from 'node:crypto';

/** Signed minute drain. It is separate from the mission runner and accepts no browser session. */
export const TEABLE_BUDGET_PATH = '/api/teable-budget';
const context = 'tracegrid-teable-budget/v1:appbZgHbvZ5bQ0pmIeb';

export function teableBudgetSignature(body: string, timestamp: string, secret: string) {
  const key = createHmac('sha256', secret).update(context).digest();
  return createHmac('sha256', key).update(`${timestamp}\nPOST\n${TEABLE_BUDGET_PATH}\n${body}`).digest('hex');
}

export function verifiedTeableBudgetRequest(body: string, headers: Headers, secret: string | undefined, now = Date.now()) {
  const timestamp = headers.get('x-tracegrid-time') ?? '';
  const signature = headers.get('x-tracegrid-signature') ?? '';
  if (!secret || !/^\d{13}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 60_000 || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = teableBudgetSignature(body, timestamp, secret);
  return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'));
}
