export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Forwards one edge request to a Next.js route served by the Cloudflare worker. */
export function proxyTo(context: EventContext<unknown, string, unknown>, pathname: string): Promise<Response> {
  const url = new URL(context.request.url);
  url.pathname = pathname;
  const method = context.request.method.toUpperCase();
  const headers = new Headers(context.request.headers);
  headers.delete("host");
  const hasBody = method !== "GET" && method !== "HEAD";
  return fetch(new Request(url, {
    method,
    headers,
    body: hasBody ? context.request.body : undefined,
    redirect: "manual",
  }));
}
