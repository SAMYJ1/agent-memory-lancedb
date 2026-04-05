function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

export function createRetriever({ store, provider, config = {} }) {
  const vectorWeight = config.vectorWeight ?? 0.7;
  const textWeight = config.textWeight ?? 0.3;

  return {
    async recall(query, options = {}) {
      const limit = options.limit ?? 5;
      const scopeFilter = options.scopeFilter;
      const [queryVector] = await provider.embedQuery([query]);
      const [vectorResults, textResults] = await Promise.all([
        store.vectorSearch(queryVector, limit * 2, scopeFilter),
        store.textSearch(query, limit * 2, scopeFilter)
      ]);

      const merged = new Map();
      for (const result of vectorResults) {
        merged.set(result.item.id, {
          item: result.item,
          score: clamp01(result.score * vectorWeight),
          sources: { vector: result.score }
        });
      }
      for (const result of textResults) {
        const existing = merged.get(result.item.id);
        if (existing) {
          existing.score = clamp01(existing.score + result.score * textWeight + result.item.importance * 0.05);
          existing.sources.text = result.score;
        } else {
          merged.set(result.item.id, {
            item: result.item,
            score: clamp01(result.score * textWeight + result.item.importance * 0.05),
            sources: { text: result.score }
          });
        }
      }

      const items = Array.from(merged.values())
        .sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt)
        .slice(0, limit);

      await Promise.all(items.map((item) => store.touchAccess(item.item.id)));
      return items;
    }
  };
}
