/** Proof-of-concept organization scope. A later tenant replaces these with the signed-in organization. */
export const TRACEGRID_TENANT_ID = process.env.TRACEGRID_TENANT_ID?.trim() || 'tracegrid';
export const TRACEGRID_ORGANIZATION_ID = process.env.TRACEGRID_ORGANIZATION_ID?.trim() || TRACEGRID_TENANT_ID;
