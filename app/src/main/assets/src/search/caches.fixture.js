/* CacheStorage in memory, as search/cache.js uses it (its tests, the worker's and the engine's). */
export function memoryCaches() {
  /** @type {Map<string, Map<string, Response>>} */ const stores = new Map();
  const key = (/** @type {any} */ req) => new URL(typeof req === 'string' ? req : req.url, 'https://app.test/').href;
  const open = async (/** @type {string} */ name) => {
    const m = stores.get(name) || new Map();
    stores.set(name, m);
    return {
      match: async (/** @type {any} */ req) => { const r = m.get(key(req)); return r ? r.clone() : undefined; },
      put: async (/** @type {any} */ req, /** @type {Response} */ res) => { m.set(key(req), res.clone()); },
      delete: async (/** @type {any} */ req) => m.delete(key(req)),
      keys: async () => [...m.keys()].map((url) => ({ url })),
    };
  };
  return { stores, open, delete: async (/** @type {string} */ name) => stores.delete(name), keys: async () => [...stores.keys()] };
}
