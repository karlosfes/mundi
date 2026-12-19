import { test } from "node:test";
import assert from "node:assert/strict";
import { createPortraits } from "./src/portraits.js";

globalThis.Image = class {
  async decode() {}
};
globalThis.window = new EventTarget();
const attrs = new Map();
globalThis.document = {
  querySelectorAll: () => [
    {
      getAttribute: (key) => attrs.get(key),
      setAttribute: (key, value) => attrs.set(key, value),
    },
  ],
};
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
test("a decoded portrait only replaces its own placeholder and shares one request", async () => {
  let count = 0;
  const cache = createPortraits(async () => {
    count++;
    return png;
  });
  const initial = cache.picture("a");
  assert.equal(initial, cache.picture("a"));
  attrs.set("src", initial);
  attrs.set("data-src", "different");
  attrs.set("style", "background:url(" + initial + ")");
  const result = await cache.response(initial);
  assert.equal(result.headers.get("Content-Type"), "image/png");
  const url = cache.picture("a");
  assert.notEqual(url, initial);
  assert.equal(attrs.get("src"), url);
  assert.equal(attrs.get("style"), "background:url(" + url + ")");
  assert.equal(attrs.get("data-src"), "different");
  assert.equal(count, 1);
});
test("large libraries have bounded concurrent reads", async () => {
  let active = 0,
    peak = 0;
  const cache = createPortraits(async () => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    return png;
  });
  const urls = Array.from({ length: 15 }, (_, i) => cache.picture("image" + i));
  const responses = await Promise.all(urls.map((url) => cache.response(url)));
  assert.ok(responses.every((r) => r.ok));
  assert.equal(peak, 4);
});

test('search skips offscreen thumbnails and loads a reused result node', async () => {
  let intersect;
  globalThis.IntersectionObserver = class {
    constructor(cb) { intersect = cb; }
    observe() {}
    disconnect() {}
  };
  try {
    const reads = [];
    const cache = createPortraits(async (id, small) => {
      reads.push([id, small]);
      return new Blob([Buffer.from(png, "base64")], {type:"image/png"});
    });
    const urls = Array.from({length: 250}, (_,i) => cache.picture('card'+i,true));
    const img = {getAttribute: () => urls[249]};
    cache.observe({querySelectorAll: () => [img]});
    assert.equal(reads.length, 0);
    intersect([{target: img, isIntersecting: true}]);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(reads,[['card249',true]]);
    assert.notEqual(cache.picture('card249',true),urls[249]);
  } finally {
    delete globalThis.IntersectionObserver;
  }
});
