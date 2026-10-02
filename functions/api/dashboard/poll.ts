import { pollIntervals } from "../../../lib/tracegrid/dashboard/poll";
import { json } from "../../_lib/http";

type PollEnv = {
  TRACEGRID_POLL_ACTIVE_MS?: string;
  TRACEGRID_POLL_IDLE_MS?: string;
  TRACEGRID_POLL_BACKOFF_MS?: string;
};

/** Publishes the 2s / 5s / 15s dashboard cadence from the worker variables. */
export const onRequestGet: PagesFunction<PollEnv> = (context) => json({
  route: "/api/dashboard/poll",
  runtime: "cloudflare-pages",
  intervals: pollIntervals(context.env),
  hidden: "backoff",
  rateLimit: "backoff",
});
