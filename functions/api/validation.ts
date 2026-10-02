import { json } from "../_lib/http";

/** Validation stays inside the mission conductor. This route does not record a validation result. */
export const onRequest: PagesFunction = () => json({
  route: "/api/validation",
  runtime: "cloudflare-pages",
  handledBy: "/api/missions",
  detail: "Mission validation runs in the Next.js conductor served by the Cloudflare worker.",
});
