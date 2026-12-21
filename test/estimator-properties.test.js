import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KV_TYPES, kvTotalBytes, placeLayers, planCandidates } from '../src/core/estimator.js';
import { fitsFullyOnGpu, kvTypesFor, pickVariant } from '../src/core/profiles.js';

const MiB = 1024 ** 2;
const GiB = 1024 ** 3;
const ALL_KV = ['f16', 'q8_0', 'q4_0'];
const CONTEXTS = [2048, 4096, 8192, 16384, 32768];
const GPU_COUNTS = [0, 1, 2, 4];

function createRng(seed = 1337) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function generateModel(rng, { nLayers, isMoE, slidingWindowOn } = {}) {
  const layers = nLayers ?? randInt(rng, 4, 64);
  const moe = isMoE ?? (rng() < 0.4);
  const swa = slidingWindowOn ?? (rng() < 0.35);
  const kvHeads = pick(rng, [2, 4, 8, 16]);
  const keyLen = pick(rng, [64, 128]);
  const valLen = pick(rng, [64, 128]);
  const perLayerMiB = randInt(rng, 40, 400);
  const layerBytes = Array.from({ length: layers }, () => perLayerMiB * MiB);
  const expertFrac = moe ? 0.65 + rng() * 0.25 : 0;
  const layerExpertBytes = layerBytes.map((b) => Math.round(b * expertFrac));
  const outputBytes = randInt(rng, 100, 800) * MiB;
  const embdBytes = randInt(rng, 100, 600) * MiB;
  const fileBytes = layerBytes.reduce((a, b) => a + b, 0) + outputBytes + embdBytes;
  const swaLayers = swa ? Array.from({ length: layers }, (_, i) => i).filter((i) => i % 2 === 0) : [];

  return {
    arch: moe ? 'qwen2moe' : 'llama',
    nLayers: layers,
    nEmbd: kvHeads * keyLen * 2,
    nHead: kvHeads * 4,
    nHeadKv: kvHeads,
    keyLen,
    valLen,
    vocab: pick(rng, [32000, 65536, 128256, 152064]),
    trainContext: 32768,
    layerBytes,
    layerExpertBytes,
    outputBytes,
    embdBytes,
    kvHeadsPerLayer: Array(layers).fill(kvHeads),
    slidingWindow: swa ? pick(rng, [1024, 2048, 4096]) : null,
    swaLayers,
    nExperts: moe ? pick(rng, [8, 16, 64, 128]) : 0,
    nExpertsUsed: moe ? pick(rng, [2, 4, 8]) : 0,
    isMoE: moe,
    fileBytes,
    bitsPerWeight: 4.5,
  };
}

function generateGpus(rng, count) {
  return Array.from({ length: count }, (_, index) => {
    const totalGiB = pick(rng, [4, 8, 12, 16, 24, 48]);
    const totalBytes = totalGiB * GiB;
    const usedFrac = rng() * 0.4;
    const usedBytes = Math.round(totalBytes * usedFrac);
    const freeBytes = totalBytes - usedBytes;
    return {
      index,
      name: `MockGPU-${totalGiB}G`,
      totalBytes,
      usedBytes,
      freeBytes,
      bandwidthGBps: pick(rng, [256, 448, 672, 1008]),
    };
  });
}

function generateHardware(rng, gpuCount) {
  const count = gpuCount ?? pick(rng, GPU_COUNTS);
  const physicalCores = pick(rng, [4, 8, 12, 16]);
  return {
    cpu: { physicalCores, threads: physicalCores * 2 },
    ramBandwidthGBps: pick(rng, [35, 50, 80, 120]),
    gpus: generateGpus(rng, count),
  };
}

function scaleModel(meta, bpw) {
  const factor = bpw / meta.bitsPerWeight;
  return {
    ...meta,
    bitsPerWeight: bpw,
    layerBytes: meta.layerBytes.map((b) => Math.round(b * factor)),
    layerExpertBytes: meta.layerExpertBytes.map((b) => Math.round(b * factor)),
    outputBytes: Math.round(meta.outputBytes * factor),
    embdBytes: Math.round(meta.embdBytes * factor),
    fileBytes: Math.round(meta.fileBytes * factor),
  };
}

test('kvTotalBytes is finite, non-negative, and monotonic in context and KV precision (US-05 / AC-03)', () => {
  const rng = createRng(1337);
  for (let i = 0; i < 100; i++) {
    const meta = generateModel(rng);
    const ctx = pick(rng, CONTEXTS);
    const f16 = kvTotalBytes(meta, ctx, 'f16');
    const q8 = kvTotalBytes(meta, ctx, 'q8_0');
    const q4 = kvTotalBytes(meta, ctx, 'q4_0');
    const f16Double = kvTotalBytes(meta, ctx * 2, 'f16');

    for (const val of [f16, q8, q4, f16Double]) {
      assert.equal(Number.isFinite(val), true);
      assert.ok(val >= 0);
    }
    assert.ok(f16Double >= f16);
    assert.ok(f16 >= q8 && q8 >= q4);
  }
});

test('placeLayers upholds layer conservation, finite memory, and fullOffload invariants across multi-GPU and MoE configs (US-05 / AC-03)', () => {
  const rng = createRng(2026);
  for (let i = 0; i < 150; i++) {
    const meta = generateModel(rng);
    const gpus = generateGpus(rng, pick(rng, GPU_COUNTS));
    const ctx = pick(rng, CONTEXTS);
    const kvType = pick(rng, ALL_KV);
    const cpuMoeLayers = meta.isMoE ? randInt(rng, 0, meta.nLayers) : 0;

    const res = placeLayers(meta, gpus, { ctx, kvType, cpuMoeLayers });

    assert.equal(Number.isInteger(res.gpuLayers), true);
    assert.ok(res.gpuLayers >= 0 && res.gpuLayers <= res.totalLayers);
    assert.equal(res.totalLayers, meta.nLayers + 1);
    assert.equal(res.layersPerGpu.length, gpus.length);

    const sumPerGpu = res.layersPerGpu.reduce((sum, entry) => sum + entry.layers, 0);
    assert.equal(sumPerGpu, meta.nLayers - res.cpuLayers);
    for (const entry of res.layersPerGpu) {
      assert.ok(entry.layers >= 0);
      assert.equal(Number.isFinite(entry.bytes), true);
      assert.equal(Number.isFinite(entry.budget), true);
    }

    assert.equal(Number.isFinite(res.kvBytes), true);
    assert.ok(res.kvBytes >= 0);

    if (res.fullOffload) {
      assert.equal(res.cpuLayers, 0);
      assert.equal(res.gpuLayers, meta.nLayers + 1);
    } else {
      assert.ok(res.gpuLayers <= meta.nLayers);
    }

    if (gpus.length === 0) {
      assert.equal(res.gpuLayers, 0);
      assert.equal(res.fullOffload, false);
    }
  }
});

test('planCandidates produces finite well-formed candidates with no NaN fields (US-05 / AC-03)', () => {
  const rng = createRng(4242);
  for (let i = 0; i < 100; i++) {
    const meta = generateModel(rng);
    const hw = generateHardware(rng);
    const ctx = pick(rng, CONTEXTS);

    const candidates = planCandidates(meta, hw, { ctx, kvTypes: ALL_KV });
    assert.ok(candidates.length > 0);

    for (const c of candidates) {
      assert.equal(Object.hasOwn(KV_TYPES, c.kvType), true);
      assert.equal(Number.isInteger(c.gpuLayers), true);
      assert.ok(c.gpuLayers >= 0 && c.gpuLayers <= c.totalLayers);
      assert.equal(Number.isFinite(c.predicted.tpsShort), true);
      assert.ok(c.predicted.tpsShort >= 0);
      assert.equal(Number.isFinite(c.predicted.tpsDeep), true);
      assert.ok(c.predicted.tpsDeep >= 0);
      assert.equal(Number.isFinite(c.score), true);
      assert.ok(c.score >= 0);
      assert.equal(Number.isInteger(c.threads), true);
      assert.ok(c.threads >= 1);
      assert.equal(Array.isArray(c.tensorSplit), true);
      assert.equal(c.tensorSplit.length, hw.gpus.length);
      for (const n of c.tensorSplit) {
        assert.equal(Number.isFinite(n), true);
        assert.equal(Number.isNaN(n), false);
      }
    }
  }
});

test("pickVariant('quality') never returns a non-full-offload variant without fallback: true (US-05 / AC-03)", () => {
  const rng = createRng(9001);
  const qualityKv = kvTypesFor('quality', ALL_KV);

  for (let i = 0; i < 100; i++) {
    const base = generateModel(rng, { isMoE: false });
    const bpws = [3.5, 4.8, 6.5];
    const selectedIdx = randInt(rng, 0, bpws.length - 1);
    const variants = bpws.map((bpw, idx) => ({
      key: `model-v${idx}`,
      meta: scaleModel(base, bpw),
      selected: idx === selectedIdx,
    }));
    const hw = generateHardware(rng);
    const ctx = pick(rng, CONTEXTS);

    const picked = pickVariant('quality', variants, hw, { ctx, kvTypes: ALL_KV });
    assert.ok(picked.variant !== null);

    if (!picked.fallback) {
      assert.equal(fitsFullyOnGpu(picked.variant.meta, hw, { ctx, kvTypes: qualityKv }), true);
    } else {
      for (const v of variants) {
        assert.equal(fitsFullyOnGpu(v.meta, hw, { ctx, kvTypes: qualityKv }), false);
      }
    }
  }
});
