/** A completed local reading. It is not reused, so a later attempt can call the model after the credential returns. */
export const OFFLINE_INTAKE_METHOD = 'grounded-intake/5+offline';

export function intelligenceUnavailable(message: string) {
  return /intelligence is starting up|intelligence models are currently unavailable|No TraceGrid intelligence model|intelligence is not configured|intelligence rejected its credential/.test(message);
}
