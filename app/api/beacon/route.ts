import { NextResponse } from "next/server";

/** Page views stay in the browser. They do not spend the Teable data token. */
export async function POST() {
  return new NextResponse(null, { status: 204 });
}
