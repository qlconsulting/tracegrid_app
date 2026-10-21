import { RuntimeFailure } from "./contracts";

/** Fetch Metadata is browser-controlled. Block other origins, including sibling
 * app hosts on the same site. Headerless server callers still need verified auth.
 */
export function assertSameOriginBrowserRequest(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || (!site && request.headers.has("origin"))) {
    throw new RuntimeFailure("permission_denied", "Only same-origin browser changes are permitted.", 403);
  }
}
