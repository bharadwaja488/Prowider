import { authorized, denied } from "./lib/access";
export function proxy(r: Request) {
  if (!authorized(r)) return denied();
}
export const config = { matcher: ["/dashboard/:path*", "/test-tools/:path*"] };
