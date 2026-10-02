import { proxyTo } from "../_lib/http";

/** `/api/mission` is the edge alias of the Next.js mission conductor at `/api/missions`. */
export const onRequest: PagesFunction = (context) => proxyTo(context, "/api/missions");
