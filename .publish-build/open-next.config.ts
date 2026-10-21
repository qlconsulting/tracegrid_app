import { defineCloudflareConfig } from "@opennextjs/cloudflare";

const cloudflare = defineCloudflareConfig({});

export default {
  ...cloudflare,
  // The adapter invokes the app build. Keep that on the Next.js script so it does not call this file again.
  buildCommand: "npm run build:next",
};
