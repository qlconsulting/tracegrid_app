import 'server-only';

/**
 * Latest device positions for the dashboard globe.
 * The SQL text is fixed. Callers cannot supply a statement or a host.
 * Credentials stay in the Authorization header. A missing setting sends nothing.
 */
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+aws\.clickhouse\.cloud$/;
const LATEST_POSITIONS = `SELECT device_id, toString(max(timestamp)) AS timestamp, argMax(latitude, timestamp) AS latitude, argMax(longitude, timestamp) AS longitude, argMax(speed, timestamp) AS speed FROM geo_streams.device_telemetry WHERE timestamp >= now() - INTERVAL 24 HOUR GROUP BY device_id ORDER BY timestamp DESC LIMIT 500 FORMAT JSONEachRow`;
const DEVICE_ID = /^[A-Za-z0-9:_-]{1,128}$/;

export type DevicePosition = {
  id: string;
  deviceId: string;
  lat: number;
  lng: number;
  speed: number;
  timestamp: string;
  label: string;
  sourceGroup: 'telemetry';
};

export type ClickhouseSqlTarget = { origin: string; user: string; password: string };

function clean(value: string | undefined): string {
  return value?.trim() ?? '';
}

/** HTTPS on port 8443 of a ClickHouse Cloud host. No userinfo and no other port. */
export function clickhouseSqlTarget(env: Record<string, string | undefined> = process.env): ClickhouseSqlTarget | null {
  const host = clean(env.CLICKHOUSE_HOST).toLowerCase();
  const port = clean(env.CLICKHOUSE_PORT) || '8443';
  const user = clean(env.CLICKHOUSE_SQL_USER) || clean(env.CLICKHOUSE_USER);
  const password = env.CLICKHOUSE_SQL_PASSWORD ?? env.CLICKHOUSE_PASSWORD ?? '';
  if (!HOST.test(host) || port !== '8443' || !user || !password || /\s/.test(user) || user.includes(':')) return null;
  return { origin: `https://${host}:8443/`, user, password };
}

function finite(value: unknown, limit: number): number | null {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

function position(row: unknown): DevicePosition | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const deviceId = typeof record.device_id === 'string' ? record.device_id : '';
  const lat = finite(record.latitude, 90);
  const lng = finite(record.longitude, 180);
  const speed = finite(record.speed, 1_000_000);
  const timestamp = typeof record.timestamp === 'string' ? record.timestamp : '';
  if (!DEVICE_ID.test(deviceId) || lat === null || lng === null || speed === null || !timestamp || timestamp.length > 40) return null;
  return {
    id: `device:${deviceId}`,
    deviceId,
    lat,
    lng,
    speed,
    timestamp,
    label: deviceId,
    sourceGroup: 'telemetry',
  };
}

function authorization(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user}:${password}`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

/** One fixed read. Returns no positions when ClickHouse is unset, slow, or unreadable. */
export async function latestDevicePositions(env: Record<string, string | undefined> = process.env, options: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<DevicePosition[]> {
  const target = clickhouseSqlTarget(env);
  if (!target) return [];
  const send = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 800;
  try {
    const response = await send(target.origin, {
      method: 'POST',
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Authorization: authorization(target.user, target.password),
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: LATEST_POSITIONS,
    });
    if (response.status !== 200) return [];
    const text = await response.text();
    if (text.length > 1_000_000) return [];
    const positions: DevicePosition[] = [];
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (positions.length >= 500) break;
      let row: unknown;
      try { row = JSON.parse(trimmed); } catch { return []; }
      const point = position(row);
      if (point) positions.push(point);
    }
    return positions;
  } catch {
    return [];
  }
}
