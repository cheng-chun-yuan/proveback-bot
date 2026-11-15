// 狀態存放：有 BLOB_READ_WRITE_TOKEN 時用 Vercel Blob（private），否則用記憶體（本機測試用）
const mem = new Map();
const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;
const path = (key) => `provebackbot/${key}.json`;
// 短暫的記憶體快取：Fluid Compute 會重用 instance，輪詢請求可直接命中，大幅減少 Blob 操作次數（避免用量超額被停用）
const CACHE_MS = Number(process.env.STORE_CACHE_MS || 2000);
const cache = new Map(); // key -> { at, value }

async function load(key, fallback = null) {
  if (!useBlob) return mem.has(key) ? structuredClone(mem.get(key)) : fallback;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value == null ? fallback : structuredClone(hit.value);
  const { get } = require("@vercel/blob");
  try {
    const r = await get(path(key), { access: "private", useCache: false });
    const value = r ? JSON.parse(await new Response(r.stream).text()) : null;
    cache.set(key, { at: Date.now(), value });
    return value == null ? fallback : structuredClone(value);
  } catch (e) {
    if (e && /not ?found/i.test(e.name + e.message)) return fallback;
    if (e && /403/.test(e.message)) {
      e.message += " (Blob store rejected the request: check that the store is not suspended for exceeding its usage quota, and that BLOB_READ_WRITE_TOKEN belongs to a private store)";
    }
    throw e;
  }
}

async function save(key, value) {
  if (!useBlob) { mem.set(key, structuredClone(value)); return value; }
  const { put } = require("@vercel/blob");
  await put(path(key), JSON.stringify(value), {
    access: "private", addRandomSuffix: false, allowOverwrite: true,
    contentType: "application/json", cacheControlMaxAge: 60,
  });
  cache.set(key, { at: Date.now(), value: structuredClone(value) });
  return value;
}

module.exports = { load, save, useBlob };
