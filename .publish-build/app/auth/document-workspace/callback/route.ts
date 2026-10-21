import { completePlutusDocOAuthCallback } from "@/vendor/writing-studio/lib/plutusdoc";
import { getPublicOrigin } from "@/vendor/writing-studio/lib/public-url";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function scriptValue(value: unknown): string { return JSON.stringify(value).replace(/</g, "\\u003c"); }

function callbackPage(input: { relay?: string; targetOrigin?: string }) {
  const succeeded = Boolean(input.relay && input.targetOrigin);
  const message = succeeded ? { source: "TLL_DOCUMENT_WORKSPACE_AUTH", status: "authorized", relay: input.relay } : { source: "TLL_DOCUMENT_WORKSPACE_AUTH", status: "error" };
  const targetOrigin = succeeded ? input.targetOrigin : "*";
  const title = succeeded ? "Authorization complete" : "Authorization was not completed";
  const body = succeeded ? "You can close this window and return to Connected Accounts." : "Close this window and try again from Connected Accounts.";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Document Workspace authorization</title><style>*{box-sizing:border-box}body{min-height:100vh;margin:0;display:grid;place-items:center;background:#f7f8fb;color:#172033;font:15px/1.5 system-ui,sans-serif}main{width:min(420px,calc(100% - 32px));padding:28px;border:1px solid #dfe4ed;border-radius:8px;background:#fff;box-shadow:0 16px 40px rgb(21 35 61/8%)}h1{margin:0 0 8px;font-size:20px}p{margin:0;color:#5d687b}</style></head><body><main><h1>${title}</h1><p>${body}</p></main><script>const message=${scriptValue(message)};const targetOrigin=${scriptValue(targetOrigin)};try{window.opener?.postMessage(message,targetOrigin)}catch{}${succeeded ? "setTimeout(()=>window.close(),700)" : ""}</script></body></html>`;
}

function htmlResponse(html: string, status = 200) {
  return new NextResponse(html, { status, headers: { "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'", "Content-Type": "text/html; charset=utf-8", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  if (request.nextUrl.searchParams.has("error") || !code || !state || code.length > 4_096 || state.length > 64_000) return htmlResponse(callbackPage({}), 400);
  try { return htmlResponse(callbackPage(await completePlutusDocOAuthCallback({ code, state, origin: getPublicOrigin(request) }))); }
  catch { return htmlResponse(callbackPage({}), 400); }
}
