import { NextResponse } from "next/server"
import { generateAi, type AiRequest } from "./generation"

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as AiRequest
    return NextResponse.json(await generateAi(body))
  } catch (error) {
    const message = error instanceof Error ? error.message : "Teable AI request failed"
    console.error("[AxiomForge AI]", message)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
