// 狀態存放：有 Upstash Redis 的 REST 憑證時用 Redis，否則用記憶體（本機測試用）
// Vercel Marketplace 的 Upstash 整合會設定 KV_REST_API_URL / KV_REST_API_TOKEN；直接在 Upstash 建立的則是 UPSTASH_REDIS_REST_*
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const useRedis = !!(url && token);
const mem = new Map();
const redisKey = (key) => `provebackbot:${key}`;
// 短暫的記憶體快取：Fluid Compute 會重用 instance，輪詢請求可直接命中，減少 Redis 指令數（免費額度以指令數計）
const CACHE_MS = Number(process.env.STORE_CACHE_MS || 2000);
const cache = new Map(); // key -> { at, value }

let client;
function redis() {
  if (!client) {
    const { Redis } = require("@upstash/redis");
    client = new Redis({ url, token });
  }
  return client;
}

async function load(key, fallback = null) {
  if (!useRedis) return mem.has(key) ? structuredClone(mem.get(key)) : fallback;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value == null ? fallback : structuredClone(hit.value);
  const value = await redis().get(redisKey(key)); // @upstash/redis 會自動把 JSON 解析回物件
  cache.set(key, { at: Date.now(), value });
  return value == null ? fallback : structuredClone(value);
}

async function save(key, value) {
  if (!useRedis) { mem.set(key, structuredClone(value)); return value; }
  await redis().set(redisKey(key), value); // 自動 JSON 序列化
  cache.set(key, { at: Date.now(), value: structuredClone(value) });
  return value;
}

module.exports = { load, save, useRedis };
