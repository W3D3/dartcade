/** One answer per key, reused for `ms`; a failed one is dropped, so the next call asks again. */
export function ttlCache<K, V>(ms: number, now: () => number, load: (key: K) => Promise<V>): (key: K) => Promise<V> {
  const cache = new Map<K, { at: number; value: Promise<V> }>()
  return key => {
    const hit = cache.get(key)
    if (hit && now() - hit.at < ms) return hit.value
    const entry = { at: now(), value: load(key) }
    cache.set(key, entry)
    entry.value.catch(() => cache.delete(key))
    return entry.value
  }
}
