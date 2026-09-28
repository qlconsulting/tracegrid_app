import type { Mission } from '../intelligence-types';
/** Generated phrasing is presentation, not new human evidence. */
export function authoredDescription(mission:Mission){const origin=mission.intake?.descriptionOrigin;return origin&&mission.description===origin.generated?origin.original:mission.description;}
