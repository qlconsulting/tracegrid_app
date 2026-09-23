import { createTraceGridWorker } from '../../../lib/tracegrid-tools';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export const POST = createTraceGridWorker({ env: key => process.env[key] });
