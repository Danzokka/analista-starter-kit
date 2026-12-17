import { NextRequest, NextResponse } from "next/server";
import { begin, flowCookie, hostMatches, provider, settings } from "@/lib/entra";

export async function GET(request: NextRequest) {
  const s = settings();
  if (!s || !hostMatches(request.headers, s)) return new NextResponse(null, { status: 404 });
  try {
    const { url, flow } = await begin(await provider(s), s.origin);
    const response = NextResponse.redirect(url);
    response.headers.set("Cache-Control", "no-store");
    response.cookies.set(flowCookie, flow, {
      httpOnly: true, secure: s.origin.startsWith("https:"), sameSite: "lax", path: "/", maxAge: 600,
    });
    return response;
  } catch {
    return NextResponse.redirect(new URL("/admin/login?sso=erro", s.origin));
  }
}
