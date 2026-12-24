export interface Status {
  ready: boolean;
  firstMs: number | null;
  checked: number;
  latencyMs: number;
}
export class Probes {
  private created = Date.now();
  private stopped = false;
  private timers = new Set<NodeJS.Timeout>();
  state: Record<string, Status> = {};
  add(name: string, task: () => Promise<unknown>, period = 15000) {
    const s: Status = (this.state[name] = {
      ready: false,
      firstMs: null,
      checked: 0,
      latencyMs: 0,
    });
    const check = async () => {
      const t = Date.now();
      try {
        const result = await task();
        s.ready = result === true;
      } catch {
        s.ready = false;
      }
      s.checked = Date.now();
      s.latencyMs = s.checked - t;
      if (s.ready && s.firstMs === null) s.firstMs = s.checked - this.created;
      if (this.stopped) return;
      const timer = setTimeout(
        () => {
          this.timers.delete(timer);
          void check();
        },
        s.ready ? period : 2200,
      );
      this.timers.add(timer);
      timer.unref();
    };
    void check();
  }
  stop() {
    this.stopped = true;
    for (const timer of this.timers) clearTimeout(timer);
  }
}
export async function getProbe(url: string, ms = 4000) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(ms),
    redirect: "error",
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  return await response.json();
}
export async function fhirReady() {
  const result = await getProbe(
    "http://fhir:8080/fhir/Observation?_summary=count",
    12000,
  );
  return (
    result?.resourceType === "Bundle" &&
    result.type === "searchset" &&
    Number.isInteger(result.total)
  );
}
export function allowedChannels(fhir: boolean, mail: boolean) {
  return [...(fhir ? ["Claim"] : []), ...(mail ? ["Email"] : [])];
}
