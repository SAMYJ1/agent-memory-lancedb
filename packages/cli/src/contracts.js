export function formatMemoryItem(item, extra = {}) {
  return {
    id: item.id,
    text: item.text,
    scope: item.scope,
    kind: item.kind,
    importance: item.importance,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    lastAccessedAt: item.lastAccessedAt,
    accessCount: item.accessCount,
    source: item.source,
    ...extra
  };
}

export function okEnvelope(action, fields = {}) {
  return {
    ok: true,
    action,
    ...fields
  };
}

export function errorEnvelope(action, error, fields = {}) {
  return {
    ok: false,
    action,
    error,
    ...fields
  };
}
