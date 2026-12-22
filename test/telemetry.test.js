import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleRam, sampleGpus, startTelemetrySampler } from '../src/core/telemetry.js';
import { nvidiaGpus, clearNvidiaGpuCache, startVramSampler } from '../src/core/hardware.js';

test('sampleRam returns correct structure and values', () => {
  const result = sampleRam();

  assert.ok(typeof result === 'object' && result !== null);
  assert.ok('totalBytes' in result);
  assert.ok('freeBytes' in result);
  assert.ok('usedBytes' in result);
  assert.ok('percent' in result);

  assert.ok(typeof result.totalBytes === 'number' && result.totalBytes > 0);
  assert.ok(typeof result.freeBytes === 'number' && result.freeBytes > 0);
  assert.ok(typeof result.usedBytes === 'number' && result.usedBytes >= 0);
  assert.ok(typeof result.percent === 'number' && result.percent >= 0 && result.percent <= 100);

  assert.equal(result.usedBytes + result.freeBytes, result.totalBytes);
});

test('sampleGpus returns Promise resolving to array', async () => {
  const result = await sampleGpus();

  assert.ok(Array.isArray(result));

  if (result.length > 0) {
    for (const gpu of result) {
      assert.ok('index' in gpu);
      assert.ok('name' in gpu);
      assert.ok('totalBytes' in gpu);
      assert.ok('usedBytes' in gpu);
      assert.ok('freeBytes' in gpu);
      assert.ok('percent' in gpu);

      assert.ok(typeof gpu.index === 'number');
      assert.ok(typeof gpu.totalBytes === 'number' && gpu.totalBytes > 0);
      assert.ok(typeof gpu.usedBytes === 'number' && gpu.usedBytes >= 0);
      assert.ok(typeof gpu.freeBytes === 'number' && gpu.freeBytes >= 0);
      assert.ok(typeof gpu.percent === 'number' && gpu.percent >= 0 && gpu.percent <= 100);

      assert.ok(gpu.usedBytes <= gpu.totalBytes);
      assert.ok(gpu.freeBytes <= gpu.totalBytes);
      assert.ok(gpu.usedBytes + gpu.freeBytes <= gpu.totalBytes);
    }
  }
});

test('startTelemetrySampler calls callback with correct structure', async () => {
  let sampler;
  const sample = await new Promise((resolve) => {
    sampler = startTelemetrySampler((s) => {
      resolve(s);
    }, 20);
  });
  sampler.stop();

  assert.ok(typeof sample === 'object' && sample !== null);
  assert.ok('cpu' in sample);
  assert.ok('ram' in sample);
  assert.ok('gpus' in sample);

  assert.ok(typeof sample.cpu.percent === 'number' && sample.cpu.percent >= 0);

  assert.ok(typeof sample.ram === 'object' && sample.ram !== null);
  assert.ok('totalBytes' in sample.ram);
  assert.ok('freeBytes' in sample.ram);
  assert.ok('usedBytes' in sample.ram);
  assert.ok('percent' in sample.ram);

  assert.ok(typeof sample.ram.totalBytes === 'number' && sample.ram.totalBytes > 0);
  assert.ok(typeof sample.ram.freeBytes === 'number' && sample.ram.freeBytes >= 0);
  assert.ok(typeof sample.ram.usedBytes === 'number' && sample.ram.usedBytes >= 0);
  assert.ok(typeof sample.ram.percent === 'number' && sample.ram.percent >= 0 && sample.ram.percent <= 100);

  assert.equal(sample.ram.usedBytes + sample.ram.freeBytes, sample.ram.totalBytes);
});

test('startTelemetrySampler stops correctly', async () => {
  let callCount = 0;
  let sampler;

  await new Promise((resolve) => {
    sampler = startTelemetrySampler(() => {
      callCount++;
      if (callCount === 1) resolve();
    }, 20);
  });

  sampler.stop();
  const countAtStop = callCount;
  await new Promise((resolve) => setTimeout(resolve, 80));

  assert.equal(callCount, countAtStop);
});

test('nvidiaGpus coalesces concurrent in-flight and fresh-window queries across callers (US-04 / AC-01)', async (t) => {
  clearNvidiaGpuCache();
  t.after(() => clearNvidiaGpuCache());

  let calls = 0;
  const query = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 25));
    return [{ index: 0, name: 'RTX 5070', totalBytes: 12e9, usedBytes: 4e9, freeBytes: 8e9 }];
  };

  const results = await Promise.all([
    nvidiaGpus({ query, cacheTtlMs: 250 }),
    nvidiaGpus({ query, cacheTtlMs: 250 }),
    nvidiaGpus({ query, cacheTtlMs: 250 }),
  ]);

  assert.equal(calls, 1);
  assert.equal(results.length, 3);
  for (const list of results) {
    assert.equal(list.length, 1);
    assert.equal(list[0].usedBytes, 4e9);
  }

  const cached = await nvidiaGpus({ query, cacheTtlMs: 250 });
  assert.equal(calls, 1);
  assert.equal(cached[0].usedBytes, 4e9);

  const forced = await nvidiaGpus({ query, force: true, cacheTtlMs: 250 });
  assert.equal(calls, 2);
  assert.equal(forced[0].usedBytes, 4e9);
});

test('concurrent startTelemetrySampler and startVramSampler share coalesced GPU polling and tear down cleanly (US-04 / AC-01, AC-03)', async (t) => {
  clearNvidiaGpuCache();
  let vramSampler = null;
  let telemetrySampler = null;
  t.after(() => {
    vramSampler?.stop();
    telemetrySampler?.stop();
    clearNvidiaGpuCache();
  });

  let queryCalls = 0;
  const query = async () => {
    queryCalls++;
    return [{ index: 0, name: 'RTX 5070', totalBytes: 12e9, usedBytes: 3e9, freeBytes: 9e9 }];
  };

  let sampleCount = 0;
  vramSampler = startVramSampler(30, {
    poll: () => nvidiaGpus({ query, cacheTtlMs: 200 }),
  });

  await new Promise((resolve) => {
    telemetrySampler = startTelemetrySampler(() => {
      sampleCount++;
      if (sampleCount === 1) resolve();
    }, 30, {
      sampleGpusFn: () => sampleGpus({ poll: () => nvidiaGpus({ query, cacheTtlMs: 200 }) }),
    });
  });

  const peaks = vramSampler.stop();
  telemetrySampler.stop();
  const countAtStop = sampleCount;

  await new Promise((r) => setTimeout(r, 60));

  assert.equal(queryCalls, 1);
  assert.equal(peaks[0], 3e9);
  assert.equal(sampleCount, countAtStop);
});
