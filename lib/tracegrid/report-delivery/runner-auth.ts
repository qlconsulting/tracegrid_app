import { createHmac, timingSafeEqual } from 'node:crypto';

/** Signed machine endpoint for reports TraceGrid emails when complete. It accepts no browser session. */
export const REPORT_DELIVERY_PATH = '/api/report-deliveries/worker.json';
const context = 'tracegrid-report-delivery/v1:appbZgHbvZ5bQ0pmIeb';

export function deliverySignature(body: string, timestamp: string, secret: string) {
  const key = createHmac('sha256', secret).update(context).digest();
  return createHmac('sha256', key).update(`${timestamp}\nPOST\n${REPORT_DELIVERY_PATH}\n${body}`).digest('hex');
}

export function verifiedDeliveryRequest(body: string, headers: Headers, secret: string | undefined, now = Date.now()) {
  const timestamp = headers.get('x-tracegrid-time') ?? '', signature = headers.get('x-tracegrid-signature') ?? '';
  if (!secret || !/^\d{13}$/.test(timestamp) || Math.abs(now - Number(timestamp)) > 60_000 || !/^[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(deliverySignature(body, timestamp, secret), 'hex'));
}
