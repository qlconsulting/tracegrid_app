import { createHash, timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import { generateAi, isAiConfigured } from "../../ai/generation"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_BODY_BYTES = 64 * 1024

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(status === 401 ? { "WWW-Authenticate": 'Bearer realm="AxiomForge"' } : {}),
    },
  })
}

function authenticate(request: Request): Response | null {
  const verifier = process.env.AXIOMFORGE_TRACEGRID_KEY_SHA256
  // A missing or malformed verifier must never disable authentication.
  if (!verifier || !/^[a-f\d]{64}$/i.test(verifier)) {
    return json({ error: "Machine API unavailable" }, 503)
  }

  const bearer = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "")
  if (!bearer) return json({ error: "Unauthorized" }, 401)

  const actual = createHash("sha256").update(bearer[1], "utf8").digest()
  const expected = Buffer.from(verifier, "hex")
  if (!timingSafeEqual(actual, expected)) {
    return json({ error: "Unauthorized" }, 401)
  }
  return null
}

class BodyError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

async function readBoundedBody(request: Request): Promise<unknown> {
  const declaredLength = request.headers.get("content-length")
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) throw new BodyError(400, "Invalid body length")
    if (Number(declaredLength) > MAX_BODY_BYTES) {
      throw new BodyError(413, "Request body exceeds 64 KiB")
    }
  }
  const reader = request.body?.getReader()
  if (!reader) throw new BodyError(400, "JSON body required")

  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY_BYTES) {
        // Cancel without waiting for an untrusted sender to finish the stream.
        void reader.cancel().catch(() => {})
        throw new BodyError(413, "Request body exceeds 64 KiB")
      }
      chunks.push(value)
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)))
  } catch (error) {
    if (error instanceof BodyError) throw error
    throw new BodyError(400, "Invalid JSON body")
  } finally {
    reader.releaseLock()
  }
}

export async function GET(request: Request) {
  const denied = authenticate(request)
  if (denied) return denied
  const ready = isAiConfigured()
  return json({ ready }, ready ? 200 : 503)
}

export async function POST(request: Request) {
  // Authenticate before inspecting content type, length, or reading any body bytes.
  const denied = authenticate(request)
  if (denied) return denied

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()
  if (contentType !== "application/json") {
    return json({ error: "Content-Type must be application/json" }, 415)
  }

  let body: unknown
  try {
    body = await readBoundedBody(request)
  } catch (error) {
    if (error instanceof BodyError) return json({ error: error.message }, error.status)
    return json({ error: "Invalid JSON body" }, 400)
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Expected an agent specification request" }, 400)
  }
  const input = body as Record<string, unknown>
  if (
    input.action !== "final" || input.mode !== "agent" ||
    !input.state || typeof input.state !== "object" || Array.isArray(input.state) ||
    Object.keys(input).some((key) => !["action", "mode", "state"].includes(key))
  ) {
    return json({ error: "Expected only action final, mode agent, and an object state" }, 400)
  }
  if (!isAiConfigured()) return json({ error: "Agent generation unavailable" }, 503)

  try {
    return json(await generateAi({ action: "final", mode: "agent", state: input.state }))
  } catch {
    // Upstream errors can contain sensitive details. Never echo or log them here.
    return json({ error: "Agent specification generation failed" }, 502)
  }
}
