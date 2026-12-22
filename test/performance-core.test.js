import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { detectHardware } from '../src/core/hardware.js';
import { which, clearWhichCache } from '../src/core/util.js';
import { Tuner, ENGINES, detectEngines } from '../src/core/tuner.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('detectHardware skips si.graphics() when NVIDIA/AMD GPU exists and uses it only as fallback (US-03 / AC-01)', async () => {
  const siCpu = async () => ({ manufacturer: 'AMD', brand: 'Ryzen', physicalCores: 8, cores: 16, flags: 'avx2' });
  const siMem = async () => ({ total: 32 * 1024 ** 3, available: 24 * 1024 ** 3 });
  const siOsInfo = async () => ({ distro: 'Linux', release: '6.0' });

  let siGraphicsCalls = 0;
  const siGraphics = async () => {
    siGraphicsCalls += 1;
    return { controllers: [{ vendor: 'Intel', model: 'Arc A770', vram: 16384 }] };
  };

  // Case A: NVIDIA present
  const hwNvidia = await detectHardware({
    siCpu,
    siMem,
    siOsInfo,
    siGraphics,
    getNvidia: async () => [{
      vendor: 'nvidia',
      backend: 'cuda',
      index: 0,
      name: 'RTX 4090',
      totalBytes: 24e9,
      usedBytes: 0,
      freeBytes: 24e9,
      pcieGBps: 31.5,
      displayAttached: false,
      bandwidthGBps: 1008,
    }],
    getAmd: async () => [],
    getApple: async () => [],
  });
  assert.equal(siGraphicsCalls, 0);
  assert.equal(hwNvidia.gpus[0].name, 'RTX 4090');

  // Case B: AMD present
  siGraphicsCalls = 0;
  const hwAmd = await detectHardware({
    siCpu,
    siMem,
    siOsInfo,
    siGraphics,
    getNvidia: async () => [],
    getAmd: async () => [{
      vendor: 'amd',
      backend: 'rocm',
      index: 0,
      name: 'RX 7900',
      totalBytes: 24e9,
      usedBytes: 0,
      freeBytes: 24e9,
      pcieGBps: null,
      displayAttached: false,
      bandwidthGBps: 800,
    }],
    getApple: async () => [],
  });
  assert.equal(siGraphicsCalls, 0);
  assert.equal(hwAmd.gpus[0].vendor, 'amd');

  // Case C: Fallback to si.graphics()
  siGraphicsCalls = 0;
  const hwFallback = await detectHardware({
    siCpu,
    siMem,
    siOsInfo,
    siGraphics,
    getNvidia: async () => [],
    getAmd: async () => [],
    getApple: async () => [],
  });
  assert.equal(siGraphicsCalls, 1);
  assert.equal(hwFallback.gpus[0].name, 'Arc A770');
});

test('which caches positive lookups per PATH, invalidates on PATH change or clear, and never caches misses (US-03 / AC-02)', async (t) => {
  const originalPath = process.env.PATH;
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'llm-tuner-which-'));

  t.after(async () => {
    if (originalPath === undefined) {
      delete process.env.PATH;
    } else {
      process.env.PATH = originalPath;
    }
    clearWhichCache();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  const dirA = path.join(tmpRoot, 'dirA');
  const dirB = path.join(tmpRoot, 'dirB');
  await fs.mkdir(dirA, { recursive: true });
  await fs.mkdir(dirB, { recursive: true });

  const binName = `fakebin${process.platform === 'win32' ? '.exe' : ''}`;
  const binA = path.join(dirA, binName);
  const binB = path.join(dirB, binName);
  await fs.writeFile(binA, '');
  await fs.writeFile(binB, '');

  process.env.PATH = dirA;
  clearWhichCache();

  assert.equal(await which('fakebin'), binA);

  await fs.rm(binA);
  assert.equal(await which('fakebin'), binA);

  process.env.PATH = dirB;
  assert.equal(await which('fakebin'), binB);

  clearWhichCache();
  process.env.PATH = dirA;
  assert.equal(await which('fakebin'), null);

  await fs.writeFile(binA, '');
  assert.equal(await which('fakebin'), binA);
});

test('detectEngines and Tuner.variants execute independent async probes concurrently while preserving order (US-03 / AC-03)', async (t) => {
  const origLmstudio = ENGINES.lmstudio;
  const origOllama = ENGINES.ollama;
  const tempEngineId = 'fake-variants-probe';

  t.after(() => {
    ENGINES.lmstudio = origLmstudio;
    ENGINES.ollama = origOllama;
    delete ENGINES[tempEngineId];
  });

  // Part A: detectEngines concurrency and order preservation
  let detectInFlight = 0;
  let detectPeak = 0;

  ENGINES.lmstudio = {
    id: 'lmstudio',
    name: 'LM Studio',
    async detect() {
      detectInFlight += 1;
      detectPeak = Math.max(detectPeak, detectInFlight);
      try {
        await sleep(30);
        return { installed: true };
      } finally {
        detectInFlight -= 1;
      }
    },
  };

  ENGINES.ollama = {
    id: 'ollama',
    name: 'Ollama',
    async detect() {
      detectInFlight += 1;
      detectPeak = Math.max(detectPeak, detectInFlight);
      try {
        await sleep(5);
        return { installed: false };
      } finally {
        detectInFlight -= 1;
      }
    },
  };

  const detectResult = await detectEngines({ gpus: [] });
  assert.equal(detectPeak, 2);
  assert.deepEqual(detectResult.engines.map((e) => e.id), ['lmstudio', 'ollama']);

  // Part B: Tuner.variants concurrency, order preservation, and error filtering
  let metaInFlight = 0;
  let metaPeak = 0;

  ENGINES[tempEngineId] = {
    id: tempEngineId,
    name: 'Fake Variants Engine',
    capabilities: { kvTypes: ['q8_0', 'q4_0'], cpuMoe: false, variantSelect: true },
    async detect() {
      return { installed: true };
    },
    async listVariants() {
      return [
        { key: 'v0', quant: 'Q4_0', sizeBytes: 100, selected: true },
        { key: 'v1', quant: 'Q5_0', sizeBytes: 120, selected: false },
        { key: 'v2', quant: 'Q8_0', sizeBytes: 160, selected: false },
      ];
    },
    async modelMeta(_ctx, key) {
      metaInFlight += 1;
      metaPeak = Math.max(metaPeak, metaInFlight);
      try {
        if (key === 'v0') {
          await sleep(30);
          return { fileBytes: 100, bitsPerWeight: 4 };
        }
        if (key === 'v1') {
          await sleep(10);
          throw new Error('Failed to read variant v1');
        }
        await sleep(5);
        return { fileBytes: 160, bitsPerWeight: 8 };
      } finally {
        metaInFlight -= 1;
      }
    },
  };

  const tuner = new Tuner(tempEngineId, { installed: true }, { gpus: [] });
  const variants = await tuner.variants('base');
  assert.equal(metaPeak, 3);
  assert.deepEqual(variants.map((v) => v.key), ['v0', 'v2']);
});

test('Tuner.load frees VRAM only once for speed and quality profiles on a preset miss (US-03 / AC-04)', async (t) => {
  const originalConfigDir = process.env.LLM_TUNER_CONFIG_DIR;
  const tmpConfigDir = await fs.mkdtemp(path.join(os.tmpdir(), 'llm-tuner-perf-core-'));
  const tempEngineId = 'fake-vram-once';

  process.env.LLM_TUNER_CONFIG_DIR = tmpConfigDir;

  t.after(async () => {
    if (originalConfigDir === undefined) {
      delete process.env.LLM_TUNER_CONFIG_DIR;
    } else {
      process.env.LLM_TUNER_CONFIG_DIR = originalConfigDir;
    }
    delete ENGINES[tempEngineId];
    await fs.rm(tmpConfigDir, { recursive: true, force: true });
  });

  const modelMetaFixture = {
    arch: 'llama',
    nLayers: 4,
    nEmbd: 256,
    nHead: 4,
    nHeadKv: 4,
    keyLen: 64,
    valLen: 64,
    vocab: 32000,
    fileBytes: 512 * 1024 ** 2,
    layerBytes: [100e6, 100e6, 100e6, 100e6],
    layerExpertBytes: [0, 0, 0, 0],
    outputBytes: 50e6,
    embdBytes: 50e6,
    kvHeadsPerLayer: [4, 4, 4, 4],
    slidingWindow: null,
    swaLayers: [],
    nExperts: 0,
    nExpertsUsed: 0,
    isMoE: false,
  };

  const hwFixture = {
    cpu: { brand: 'Ryzen', physicalCores: 8, threads: 16, avx2: true },
    ram: { totalBytes: 32 * 1024 ** 3, availableBytes: 24 * 1024 ** 3 },
    ramBandwidthGBps: 45,
    gpus: [{
      vendor: 'nvidia',
      backend: 'cuda',
      index: 0,
      name: 'RTX 4090',
      totalBytes: 24 * 1024 ** 3,
      usedBytes: 0,
      freeBytes: 24 * 1024 ** 3,
      pcieGBps: 31.5,
      displayAttached: false,
      bandwidthGBps: 1008,
    }],
  };

  let prepareCalls = 0;
  let freeVramCalls = 0;

  ENGINES[tempEngineId] = {
    id: tempEngineId,
    name: 'Fake VRAM Once',
    capabilities: { variantSelect: true, kvTypes: ['q8_0', 'q4_0'], cpuMoe: false },
    async detect() {
      return { installed: true };
    },
    async prepare() {
      prepareCalls += 1;
    },
    async listVariants(_ctx, key) {
      return [{ key, quant: 'Q4_K_M', sizeBytes: modelMetaFixture.fileBytes, selected: true }];
    },
    async modelMeta() {
      return modelMetaFixture;
    },
    async benchmark() {
      return { ok: true, short: { genTps: 100 }, deep: { genTps: 90 } };
    },
    async apply() {
      return { ok: true, commands: [] };
    },
    async load() {
      return { ok: true };
    },
  };

  const tuner = new Tuner(tempEngineId, { installed: true }, hwFixture);
  tuner.freeVram = async () => {
    freeVramCalls += 1;
    await tuner.engine.prepare(tuner.ctx);
  };

  await tuner.load('m:q4', 4096, { profile: 'speed', force: true, dryRun: true, maxCandidates: 1 });
  assert.equal(freeVramCalls, 1);
  assert.equal(prepareCalls, 1);

  freeVramCalls = 0;
  prepareCalls = 0;
  await tuner.load('m:q4', 4096, { profile: 'quality', force: true, dryRun: true, maxCandidates: 1 });
  assert.equal(freeVramCalls, 1);
  assert.equal(prepareCalls, 1);

  freeVramCalls = 0;
  prepareCalls = 0;
  await tuner.load('m:q4', 4096, { profile: 'balanced', force: true, dryRun: true, maxCandidates: 1 });
  assert.equal(freeVramCalls, 1);
  assert.equal(prepareCalls, 1);
});
