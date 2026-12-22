import { timingSafeEqual, createHash } from "node:crypto";
export function authorized(r: Request) {
  const pass = process.env.EVALUATOR_PASSWORD?.trim();
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return (
    !!pass &&
    timingSafeEqual(
      digest(r.headers.get("authorization") || ""),
      digest("Basic " + Buffer.from("review:" + pass).toString("base64")),
    )
  );
}
export function denied() {
  return new Response("Evaluator access required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Prowider"' },
  });
}
