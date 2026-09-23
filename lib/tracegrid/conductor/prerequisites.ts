// Exact failures raised before an AxiomForge generation request is dispatched.
// Paid-operation errors and timeouts must never qualify for this recovery.
export const AXIOM_UNAVAILABLE='AxiomForge’s agent API is not available. Restore its standalone app and authenticated agent route before generating specifications.';
export const AXIOM_EXPIRED='AxiomForge’s Preview has expired. Restore its Preview or use a published endpoint before agent generation. No generation was attempted.';
const failures=new Set([
  AXIOM_UNAVAILABLE,AXIOM_EXPIRED,
  'AxiomForge’s standalone agent API is unavailable. No specification generation was attempted; restore its Preview or published endpoint.',
  'AxiomForge preview discovery failed. No agent definition was generated.',
  'AxiomForge rejected the configured API key. Verify the matching key and server verifier before running.',
]);
export const isDefinitionPrerequisiteFailure=(message:string)=>failures.has(message);
