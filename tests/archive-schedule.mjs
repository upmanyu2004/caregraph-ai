import { test } from "node:test";
import assert from "node:assert/strict";
import { scheduleSnapshots } from "../infrastructure/archive.mjs";

test("snapshot scheduler retries a delayed database, caps the delay and resets after success", async () => {
  const outcomes = [
    false,
    false,
    false,
    false,
    false,
    false,
    true,
    false,
    true,
  ];
  const pending = [],
    reported = [];
  await scheduleSnapshots(
    () => {
      if (!outcomes.shift()) throw Error("Unavailable");
    },
    (delay) => reported.push(delay),
    (fn, delay) => pending.push({ fn, delay }),
  );
  for (const minutes of [1, 2, 4, 8, 15, 15, 1440, 1, 1440]) {
    assert.equal(pending.length, 1);
    const { fn, delay } = pending.shift();
    assert.equal(delay, minutes * 60000);
    if (outcomes.length) await fn();
  }
  assert.deepEqual(
    reported.map((x) => x / 60000),
    [1, 2, 4, 8, 15, 15, 1],
  );
});
test("stopping during an active archive allows completion and suppresses the next timer", async () => {
  const controller = new AbortController();
  let completed = false,
    queued = false;
  await scheduleSnapshots(
    async () => {
      controller.abort();
      await Promise.resolve();
      completed = true;
    },
    () => assert.fail("unexpected failure"),
    () => {
      queued = true;
    },
    controller.signal,
  );
  assert.equal(completed, true);
  assert.equal(queued, false);
});
