import { setTimeout as delay } from "node:timers/promises";
const started = Date.now();
let last = "";
for (;;) {
  let pending = "API";
  try {
    const r = await fetch("http://127.0.0.1:4430/api/ready", {
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    const state = await r.json();
    if (
      r.ok &&
      state.ready &&
      state.services?.model?.ready &&
      state.services?.exchange?.ready &&
      state.services?.worker?.ready
    ) {
      console.log(
        "Private services ready at http://127.0.0.1:4430",
        JSON.stringify(state.services),
      );
      break;
    }
    pending = [
      ...(!state.database ? ["database"] : []),
      ...Object.keys(state.services || {}).filter(
        (k) => !state.services[k].ready,
      ),
    ].join(", ");
  } catch {}
  if (last !== pending) {
    last = pending;
    console.log("Waiting for", last);
  }
  if (Date.now() - started > 420000)
    throw Error("Readiness deadline exceeded. Check the private services.");
  await delay(1500);
}
