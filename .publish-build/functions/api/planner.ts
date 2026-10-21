import { json } from "../_lib/http";

/** Planning stays inside the mission conductor. This route does not start or revise a mission. */
export const onRequest: PagesFunction = () => json({
  route: "/api/planner",
  runtime: "cloudflare-pages",
  handledBy: "/api/missions",
  detail: "Mission planning runs in the Next.js conductor served by the Cloudflare worker.",
});
