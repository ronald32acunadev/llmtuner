import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readGguf, summarizeGguf, modelMetaFromFile, clearGgufMetaCache } from '../src/core/gguf.js';

const T = {
  UINT8: 0,
  INT8: 1,
  UINT16: 2,
  INT16: 3,
  UINT32: 4,
  INT32: 5,
  FLOAT32: 6,
  BOOL: 7,
  STRING: 8,
  ARRAY: 9,
  UINT64: 10,
  INT64: 11,
  FLOAT64: 12,
};

const GGML_TYPE_F16 = 1;

function u32(value) {
  const buf = Buffer.allocUnsafe(4);
  buf.writeUInt32LE(value, 0);
  return buf;
}

function u64(value) {
  const buf = Buffer.allocUnsafe(8);
  buf.writeBigUInt64LE(BigInt(value), 0);
  return buf;
}

function i64(value) {
  const buf = Buffer.allocUnsafe(8);
  buf.writeBigInt64LE(BigInt(value), 0);
  return buf;
}

function f32(value) {
  const buf = Buffer.allocUnsafe(4);
  buf.writeFloatLE(value, 0);
  return buf;
}

function boolByte(value) {
  return Buffer.from([value ? 1 : 0]);
}

function str(text) {
  const bytes = Buffer.from(text, 'utf8');
  return Buffer.concat([u64(bytes.length), bytes]);
}

function kvEntry(key, type, valueBuf) {
  return Buffer.concat([str(key), u32(type), valueBuf]);
}

function kvString(key, value) {
  return kvEntry(key, T.STRING, str(value));
}

function kvU32(key, value) {
  return kvEntry(key, T.UINT32, u32(value));
}

function kvF32(key, value) {
  return kvEntry(key, T.FLOAT32, f32(value));
}

function kvBool(key, value) {
  return kvEntry(key, T.BOOL, boolByte(value));
}

function kvI64(key, value) {
  return kvEntry(key, T.INT64, i64(value));
}

function kvArray(key, itemType, count, payloadBuf) {
  return kvEntry(key, T.ARRAY, Buffer.concat([u32(itemType), u64(count), payloadBuf]));
}

function kvU32Array(key, values) {
  return kvArray(key, T.UINT32, values.length, Buffer.concat(values.map(u32)));
}

function repeatBuf(chunk, count) {
  const out = Buffer.allocUnsafe(chunk.length * count);
  for (let i = 0; i < count; i++) {
    chunk.copy(out, i * chunk.length);
  }
  return out;
}

function tensorEntry(name, dims, ggmlType = GGML_TYPE_F16, offset = 0) {
  return Buffer.concat([
    str(name),
    u32(dims.length),
    ...dims.map(u64),
    u32(ggmlType),
    u64(offset),
  ]);
}

function buildGguf({ version = 3, kvs = [], tensors = [] }) {
  const header = Buffer.concat([
    Buffer.from('GGUF', 'ascii'),
    u32(version),
    u64(tensors.length),
    u64(kvs.length),
  ]);
  return Buffer.concat([header, ...kvs, ...tensors]);
}

async function withTempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'llmtuner-gguf-'));
  t.after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });
  return dir;
}

test('readGguf parses scalars, kept small arrays, and skipped arrays across the 4 MiB buffer boundary (US-02 / AC-01)', async (t) => {
  const dir = await withTempDir(t);
  const file = path.join(dir, 'boundary.gguf');

  const data = buildGguf({
    kvs: [
      kvString('general.architecture', 'llama'),
      kvU32('llama.block_count', 2),
      kvU32('llama.embedding_length', 256),
      kvU32('llama.attention.head_count', 4),
      kvU32Array('llama.attention.head_count_kv', [2, 2]),
      kvBool('test.flag', true),
      kvF32('test.f32', 1.5),
      kvI64('test.i64', -42),
      kvArray('test.large_f32', T.FLOAT32, 1_200_000, Buffer.alloc(1_200_000 * 4)),
      kvString('general.name', 'post-boundary-model'),
    ],
    tensors: [
      tensorEntry('blk.0.attn_k.weight', [256, 64], GGML_TYPE_F16, 0),
      tensorEntry('blk.1.ffn_up.weight', [256, 64], GGML_TYPE_F16, 256 * 64 * 2),
    ],
  });

  await fs.writeFile(file, data);

  const parsed = await readGguf(file);
  assert.equal(parsed.version, 3);
  assert.equal(parsed.kv['general.architecture'], 'llama');
  assert.equal(parsed.kv['llama.block_count'], 2);
  assert.equal(parsed.kv['llama.embedding_length'], 256);
  assert.equal(parsed.kv['llama.attention.head_count'], 4);
  assert.deepEqual(parsed.kv['llama.attention.head_count_kv'], [2, 2]);
  assert.equal(parsed.kv['test.flag'], true);
  assert.equal(parsed.kv['test.f32'], 1.5);
  assert.equal(parsed.kv['test.i64'], -42);
  assert.deepEqual(parsed.kv['test.large_f32'], { length: 1_200_000 });
  assert.equal(parsed.kv['general.name'], 'post-boundary-model');

  const summary = summarizeGguf(parsed);
  assert.equal(summary.arch, 'llama');
  assert.equal(summary.name, 'post-boundary-model');
  assert.equal(summary.nLayers, 2);
  assert.deepEqual(summary.layerBytes, [256 * 64 * 2, 256 * 64 * 2]);
  assert.equal(summary.bitsPerWeight, 16);
});

test('readGguf skips large numeric and string arrays accurately while preserving trailing metadata and tensors (US-02 / AC-02)', async (t) => {
  const dir = await withTempDir(t);
  const file = path.join(dir, 'large-arrays.gguf');

  const data = buildGguf({
    kvs: [
      kvArray('tokenizer.ggml.scores', T.FLOAT32, 200_000, Buffer.alloc(200_000 * 4)),
      kvArray('tokenizer.ggml.tokens', T.STRING, 50_000, repeatBuf(str('tok'), 50_000)),
      kvString('general.architecture', 'qwen2'),
      kvU32('qwen2.block_count', 1),
      kvU32('qwen2.embedding_length', 128),
      kvU32('qwen2.attention.head_count', 4),
    ],
    tensors: [
      tensorEntry('blk.0.attn_k.weight', [128, 32], GGML_TYPE_F16, 0),
    ],
  });

  await fs.writeFile(file, data);

  const parsed = await readGguf(file);
  assert.deepEqual(parsed.kv['tokenizer.ggml.scores'], { length: 200_000 });
  assert.deepEqual(parsed.kv['tokenizer.ggml.tokens'], { length: 50_000 });

  const summary = summarizeGguf(parsed);
  assert.equal(summary.vocab, 50_000);
  assert.equal(summary.arch, 'qwen2');
  assert.deepEqual(summary.layerBytes, [128 * 32 * 2]);
});

test('readGguf rejects malformed, truncated, and absurd-length GGUF headers promptly (US-02 / AC-03)', async (t) => {
  const dir = await withTempDir(t);

  const cases = [
    {
      name: 'invalid magic',
      bytes: Buffer.concat([Buffer.from('NOPE', 'ascii'), Buffer.alloc(20)]),
    },
    {
      name: 'truncated header',
      bytes: Buffer.concat([Buffer.from('GGUF', 'ascii'), u32(3)]),
    },
    {
      name: 'absurd nKv',
      bytes: Buffer.concat([Buffer.from('GGUF', 'ascii'), u32(3), u64(0), u64(10_000_000)]),
    },
    {
      name: 'absurd nTensors',
      bytes: Buffer.concat([Buffer.from('GGUF', 'ascii'), u32(3), u64(10_000_000), u64(0)]),
    },
    {
      name: 'absurd string length',
      bytes: Buffer.concat([
        Buffer.from('GGUF', 'ascii'),
        u32(3),
        u64(0),
        u64(1),
        u64(10_000_000_000),
      ]),
    },
    {
      name: 'absurd FLOAT32 array count',
      bytes: Buffer.concat([
        Buffer.from('GGUF', 'ascii'),
        u32(3),
        u64(0),
        u64(1),
        str('arr'),
        u32(T.ARRAY),
        u32(T.FLOAT32),
        u64(10_000_000_000),
      ]),
    },
    {
      name: 'absurd STRING array count',
      bytes: Buffer.concat([
        Buffer.from('GGUF', 'ascii'),
        u32(3),
        u64(0),
        u64(1),
        str('arr'),
        u32(T.ARRAY),
        u32(T.STRING),
        u64(10_000_000_000),
      ]),
    },
    {
      name: 'absurd tensor nDims',
      bytes: Buffer.concat([
        Buffer.from('GGUF', 'ascii'),
        u32(3),
        u64(1),
        u64(0),
        str('t'),
        u32(1000),
      ]),
    },
  ];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const file = path.join(dir, `malformed-${i}.gguf`);
    await fs.writeFile(file, c.bytes);
    await assert.rejects(() => readGguf(file), Error, `Expected rejection for ${c.name}`);
  }
});

test('modelMetaFromFile caches metadata by path, size, and mtimeMs and invalidates on change or clear (US-02 / AC-04)', async (t) => {
  clearGgufMetaCache();
  t.after(() => clearGgufMetaCache());

  const dir = await withTempDir(t);
  const file = path.join(dir, 'cached.gguf');

  const makeModel = (nLayers, name) => buildGguf({
    kvs: [
      kvString('general.architecture', 'llama'),
      kvU32('llama.block_count', nLayers),
      kvU32('llama.embedding_length', 128),
      kvU32('llama.attention.head_count', 4),
      kvString('general.name', name),
    ],
  });

  let reads = 0;
  const reader = {
    read: async (f) => {
      reads++;
      return readGguf(f);
    },
  };

  const v1Buf = makeModel(2, 'v1');
  await fs.writeFile(file, v1Buf);

  const meta1 = await modelMetaFromFile(file, reader);
  assert.equal(reads, 1);
  assert.equal(meta1.nLayers, 2);
  assert.equal(meta1.name, 'v1');

  const meta2 = await modelMetaFromFile(file, reader);
  assert.equal(reads, 1);
  assert.equal(meta2.nLayers, 2);
  assert.equal(meta2.name, 'v1');

  const prevStat = await fs.stat(file);
  const v2Buf = makeModel(2, 'v2');
  assert.equal(v2Buf.length, v1Buf.length);
  await fs.writeFile(file, v2Buf);
  const bumpedMtime = new Date(prevStat.mtimeMs + 2000);
  await fs.utimes(file, bumpedMtime, bumpedMtime);

  const meta3 = await modelMetaFromFile(file, reader);
  assert.equal(reads, 2);
  assert.equal(meta3.name, 'v2');

  const v3Buf = makeModel(4, 'v3-longer');
  assert.notEqual(v3Buf.length, v2Buf.length);
  await fs.writeFile(file, v3Buf);

  const meta4 = await modelMetaFromFile(file, reader);
  assert.equal(reads, 3);
  assert.equal(meta4.nLayers, 4);
  assert.equal(meta4.name, 'v3-longer');

  clearGgufMetaCache();
  const meta5 = await modelMetaFromFile(file, reader);
  assert.equal(reads, 4);
  assert.equal(meta5.nLayers, 4);
  assert.equal(meta5.name, 'v3-longer');
});
