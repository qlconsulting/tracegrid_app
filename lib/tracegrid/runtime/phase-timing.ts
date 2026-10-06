/** Bounded, in-process record of how long each mission phase takes. Records durations and labels only, never payloads. */
export type PhaseSample = { phase: string; key?: string; startedAt: string; ms: number; ok: boolean };

const SAMPLE_LIMIT = 1000;
const LOG_THRESHOLD_MS = 250;
const samples: PhaseSample[] = [];

export function recordPhase(sample: PhaseSample) {
  samples.push(sample);
  if (samples.length > SAMPLE_LIMIT) samples.splice(0, samples.length - SAMPLE_LIMIT);
  if (sample.ms >= LOG_THRESHOLD_MS) console.info(`[tracegrid:phase] ${sample.startedAt} ${sample.phase}${sample.key ? ` ${sample.key}` : ''} ${sample.ms}ms${sample.ok ? '' : ' failed'}`);
}

export function recentPhases(key?: string): PhaseSample[] {
  return samples.filter(sample => !key || sample.key === key).map(sample => ({ ...sample }));
}

export function resetPhasesForTests() {
  samples.length = 0;
}

export async function timePhase<T>(phase: string, work: () => Promise<T>, key?: string): Promise<T> {
  const started = Date.now();
  let ok = false;
  try {
    const value = await work();
    ok = true;
    return value;
  } finally {
    recordPhase({ phase, ...(key ? { key } : {}), startedAt: new Date(started).toISOString(), ms: Date.now() - started, ok });
  }
}

type Describe = (method: string, args: readonly unknown[]) => { phase?: string; key?: string } | undefined;

/** Times every promise-returning method of an object. Synchronous results pass through untouched. */
export function timedMethods<T extends object>(target: T, prefix: string, describe: Describe = () => undefined): T {
  const wrapped = new Map<PropertyKey, unknown>();
  return new Proxy(target, {
    get(object, property, receiver) {
      const value = Reflect.get(object, property, receiver);
      if (typeof value !== 'function' || typeof property !== 'string') return value;
      if (!wrapped.has(property)) {
        wrapped.set(property, function (this: unknown, ...args: unknown[]) {
          const started = Date.now();
          const result = value.apply(this === receiver ? object : this, args);
          if (!(result instanceof Promise)) return result;
          const label = describe(property, args);
          const sample = (ok: boolean) => recordPhase({ phase: `${prefix}.${label?.phase ?? property}`, ...(label?.key ? { key: label.key } : {}), startedAt: new Date(started).toISOString(), ms: Date.now() - started, ok });
          return result.then(output => { sample(true); return output; }, error => { sample(false); throw error; });
        });
      }
      return wrapped.get(property);
    },
  });
}

/** The conductor run id among a call's arguments, so phases group by mission. */
export function conductorRunKey(args: readonly unknown[]) {
  return args.find((arg): arg is string => typeof arg === 'string' && arg.startsWith('conductor_'));
}
