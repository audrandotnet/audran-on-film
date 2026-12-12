import test from "node:test";
import assert from "node:assert/strict";
import { findImage } from "./media-check.mjs";

test("a photo uploaded during the build is retried", async () => {
  let calls = 0;
  const delays = [];
  const result = await findImage(["16.jpg", "16.jpg"], async () =>
    new Response(null, { status: ++calls === 3 ? 200 : 404 }), async (ms) => delays.push(ms));
  assert.equal(result.url, "16.jpg");
  assert.equal(calls, 3);
  assert.deepEqual(delays, [10000, 10000]);
});

test("unpadded filenames remain supported without a delay", async () => {
  const result = await findImage(["01.jpg", "1.jpg"],
    async (url) => new Response(null, { status: url === "1.jpg" ? 200 : 404 }),
    async () => assert.fail("Unnecessary delay"));
  assert.equal(result.url, "1.jpg");
});

test("a missing photo blocks publication after bounded retries", async () => {
  let calls = 0;
  await assert.rejects(findImage(["16.jpg"], async () => {
    calls++;
    return new Response(null, { status: 404 });
  }, async () => {}), /site existant reste inchangé/);
  assert.equal(calls, 4);
});

test("server errors are not mistaken for missing photos", async () => {
  await assert.rejects(findImage(["16.jpg"],
    async () => new Response(null, { status: 503 }), async () => {}),
  /HTTP 503/);
});
