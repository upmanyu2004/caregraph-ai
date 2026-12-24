import { readFileSync } from "node:fs";
const privateServices = new Set([
  "http://model:8080",
  "http://pacs:8042",
  "http://fhir:8080",
  "http://dex:5556",
  "http://mail:8025",
]);
export function secret(name: string) {
  const file = process.env[name + "_FILE"];
  return file ? readFileSync(file, "utf8").trim() : undefined;
}
export function endpoint(name: string) {
  const raw = process.env[name + "_URL"];
  if (!raw) throw Error("Integration unavailable");
  const url = new URL(raw);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (process.env.CG_PROFILE === "private" &&
        privateServices.has(url.origin)) ||
      (process.env.NODE_ENV === "test" &&
        url.protocol === "http:" &&
        url.hostname === "127.0.0.1")
    )
  )
    throw Error("Unapproved endpoint");
  return raw.replace(/\/+$/, "");
}
export async function remote(
  name: string,
  path: string,
  options: RequestInit = {},
  timeout = 10000,
  png = false,
) {
  const token = secret(name + "_TOKEN"),
    basic = secret(name + "_BASIC");
  const headers = new Headers(options.headers);
  if (token) headers.set("authorization", "Bearer " + token);
  if (basic)
    headers.set(
      "authorization",
      "Basic " + Buffer.from(basic).toString("base64"),
    );
  const res = await fetch(endpoint(name) + path, {
    ...options,
    headers,
    signal: AbortSignal.timeout(timeout),
    redirect: "error",
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw Object.assign(Error("Integration rejected the request"), {
      integrationStatus: res.status,
    });
  }
  if (Number(res.headers.get("content-length")) > 2 * 1024 * 1024) {
    await res.body?.cancel();
    throw Error("Response limit");
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of res.body as any) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw Error("Response limit");
    parts.push(Buffer.from(chunk));
  }
  const data = Buffer.concat(parts);
  if (png) {
    if (
      res.headers.get("content-type")?.split(";")[0] !== "image/png" ||
      data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
    )
      throw Error("Expected PNG");
    return data.toString("base64");
  }
  return JSON.parse(data.toString("utf8"));
}
