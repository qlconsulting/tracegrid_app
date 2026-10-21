import 'server-only';
/** The source fallback dispatches a media task through Teable. The standing owner rule prohibits that path. */
export async function generateTeableDocumentImage(_prompt: string, _requestId: string): Promise<Uint8Array> {
  throw new Error('The secondary picture service is unavailable.');
}
