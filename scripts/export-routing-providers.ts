import { writeFileSync } from 'node:fs';
import { ROUTING_PROVIDERS_PATH, routingProviders } from './routing-providers';

writeFileSync(ROUTING_PROVIDERS_PATH, `${JSON.stringify(routingProviders(), null, 1)}\n`);
console.log(`Wrote ${ROUTING_PROVIDERS_PATH}.`);
