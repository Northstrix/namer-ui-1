import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanMockMetricKey,
  incrementMockMetric,
  initializeMockMetrics,
  readMockMetrics,
} from "./mockFirebaseStore.ts";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, val: string) {
      map.set(key, val);
    },
  };
}

test("cleanMockMetricKey normalizes Firestore-unsafe characters", () => {
  assert.equal(
    cleanMockMetricKey("color-picker:image-card:hovered:en"),
    "color-picker:image-card:hovered:en"
  );
  assert.equal(
    cleanMockMetricKey("showcase/item [1].clicked en"),
    "showcase_item_1_clicked_en"
  );
});

test("incrementMockMetric initializes new metric and increments repeatedly", () => {
  const storage = createMemoryStorage();
  const first = incrementMockMetric("hero-section-github-button:clicked:en", 1, storage);
  assert.equal(first.existed, false);
  assert.equal(first.value, 1);

  const second = incrementMockMetric("hero-section-github-button:clicked:en", 1, storage);
  assert.equal(second.existed, true);
  assert.equal(second.value, 2);

  const snapshot = readMockMetrics(storage);
  assert.equal(snapshot["hero-section-github-button:clicked:en"], 2);
});

test("initializeMockMetrics creates only missing keys without clobbering counts", () => {
  const storage = createMemoryStorage();
  incrementMockMetric("a:clicked:en", 3, storage);

  const res = initializeMockMetrics(["a:clicked:en", "b:clicked:en", "c:clicked:he"], storage);
  assert.equal(res.createdCount, 2);
  assert.equal(res.totalCount, 3);

  const snapshot = readMockMetrics(storage);
  assert.equal(snapshot["a:clicked:en"], 3);
  assert.equal(snapshot["b:clicked:en"], 0);
  assert.equal(snapshot["c:clicked:he"], 0);
});
