import { NextRequest, NextResponse } from "next/server";
import { finish, flowCookie, hostMatches, provider, settings } from "@/lib/entra";
import { startSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const s = settings();
  if (!s || !hostMatches(request.headers, s)) return new NextResponse(null, { status: 404 });
  const redirect = (path: string) => {
    const response = NextResponse.redirect(new URL(path, s.origin));
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.cookies.set(flowCookie, "", {
      path: "/", secure: s.origin.startsWith("https:"), httpOnly: true, sameSite: "lax", maxAge: 0,
    });
    return response;
  };
  const denied = "/admin/login?sso=erro";
  const flow = request.cookies.get(flowCookie)?.value;
  if (!flow || !request.nextUrl.searchParams.has("code")) return redirect(denied);
  try {
    const profile = await finish(await provider(s), s, request.nextUrl.search, flow);
    if (!profile || !(await startSession(profile))) return redirect(denied);
    return redirect("/inicio?welcome=1");
  } catch {
    return redirect(denied);
  }
}
