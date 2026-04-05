import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const TABLE_NAME = "memories";

let lancedbPromise = null;

async function loadLanceDB() {
  if (!lancedbPromise) {
    lancedbPromise = Promise.resolve(require("@lancedb/lancedb"));
  }
  return lancedbPromise;
}

function escapeSql(value) {
  return String(value).replace(/'/g, "''");
}

function toVector(value) {
  if (Array.isArray(value)) return value.map(Number);
  return Array.from(value || [], Number);
}

function normalizeEntry(row) {
  return {
    id: String(row.id),
    text: String(row.text),
    scope: row.scope ? String(row.scope) : "global",
    kind: String(row.kind || "other"),
    importance: Number(row.importance || 0),
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0),
    lastAccessedAt: Number(row.lastAccessedAt || 0),
    accessCount: Number(row.accessCount || 0),
    source: row.source ? String(row.source) : "manual",
    payload: row.payload ? JSON.parse(String(row.payload)) : {},
    embedding: toVector(row.embedding)
  };
}

export class MemoryStore {
  constructor(config) {
    this.config = config;
    this.db = null;
    this.table = null;
    this.ftsReady = false;
    this.initPromise = null;
  }

  async ensureInitialized() {
    if (this.table) return;
    if (this.initPromise) {
      await this.initPromise;
      return;
    }

    this.initPromise = (async () => {
      mkdirSync(this.config.dbPath, { recursive: true });
      const lancedb = await loadLanceDB();
      this.db = await lancedb.connect(this.config.dbPath);

      try {
        this.table = await this.db.openTable(TABLE_NAME);
      } catch {
        const schemaEntry = {
          id: "__schema__",
          text: "",
          scope: "global",
          kind: "other",
          importance: 0,
          createdAt: 0,
          updatedAt: 0,
          lastAccessedAt: 0,
          accessCount: 0,
          source: "manual",
          payload: "{}",
          embedding: Array.from({ length: this.config.vectorDim }, () => 0)
        };
        this.table = await this.db.createTable(TABLE_NAME, [schemaEntry]);
        await this.table.delete("id = '__schema__'");
      }

      try {
        const indices = await this.table.listIndices();
        const hasFts = indices?.some((index) => index.indexType === "FTS" || index.columns?.includes("text"));
        if (!hasFts) {
          await this.table.createIndex("text", {
            config: lancedb.Index.fts()
          });
        }
        this.ftsReady = true;
      } catch {
        this.ftsReady = false;
      }
    })();

    await this.initPromise;
  }

  async create(input) {
    await this.ensureInitialized();
    const now = Date.now();
    const entry = {
      id: randomUUID(),
      text: input.text,
      scope: input.scope,
      kind: input.kind,
      importance: input.importance,
      createdAt: now,
      updatedAt: now,
      lastAccessedAt: now,
      accessCount: 0,
      source: input.source || "manual",
      payload: JSON.stringify(input.payload || {}),
      embedding: input.embedding
    };
    await this.table.add([entry]);
    return normalizeEntry(entry);
  }

  async getById(id, scopeFilter) {
    await this.ensureInitialized();
    const rows = await this.table.query().where(`id = '${escapeSql(id)}'`).limit(1).toArray();
    if (rows.length === 0) return null;
    const entry = normalizeEntry(rows[0]);
    if (scopeFilter?.length && !scopeFilter.includes(entry.scope)) {
      return null;
    }
    return entry;
  }

  async update(id, updates, scopeFilter) {
    await this.ensureInitialized();
    const existing = await this.getById(id, scopeFilter);
    if (!existing) return null;

    const next = {
      ...existing,
      ...updates,
      updatedAt: Date.now(),
      payload: updates.payload ?? existing.payload
    };

    await this.table.delete(`id = '${escapeSql(id)}'`);
    await this.table.add([{
      ...next,
      payload: JSON.stringify(next.payload || {})
    }]);
    return next;
  }

  async delete(id, scopeFilter) {
    await this.ensureInitialized();
    const existing = await this.getById(id, scopeFilter);
    if (!existing) return false;
    await this.table.delete(`id = '${escapeSql(id)}'`);
    return true;
  }

  async list(scopeFilter, limit = 20, offset = 0) {
    await this.ensureInitialized();
    let query = this.table.query().limit(Math.max(limit + offset, 20));
    if (scopeFilter?.length) {
      const condition = scopeFilter.map((scope) => `scope = '${escapeSql(scope)}'`).join(" OR ");
      query = query.where(condition);
    }
    const rows = await query.toArray();
    return rows
      .map(normalizeEntry)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(offset, offset + limit);
  }

  async stats(scopeFilter) {
    const items = await this.list(scopeFilter, 10_000, 0);
    const scopeCounts = {};
    const kindCounts = {};
    for (const item of items) {
      scopeCounts[item.scope] = (scopeCounts[item.scope] || 0) + 1;
      kindCounts[item.kind] = (kindCounts[item.kind] || 0) + 1;
    }
    return {
      totalCount: items.length,
      scopeCounts,
      kindCounts
    };
  }

  async touchAccess(id) {
    const existing = await this.getById(id);
    if (!existing) return null;
    return this.update(id, {
      accessCount: existing.accessCount + 1,
      lastAccessedAt: Date.now()
    });
  }

  async vectorSearch(vector, limit = 5, scopeFilter) {
    await this.ensureInitialized();
    let query = this.table.vectorSearch(vector).distanceType("cosine").limit(Math.max(limit * 5, 20));
    if (scopeFilter?.length) {
      const condition = scopeFilter.map((scope) => `scope = '${escapeSql(scope)}'`).join(" OR ");
      query = query.where(condition);
    }
    const rows = await query.toArray();
    return rows
      .map((row) => ({
        item: normalizeEntry(row),
        score: 1 / (1 + Number(row._distance || 0))
      }))
      .slice(0, limit);
  }

  async textSearch(queryText, limit = 5, scopeFilter) {
    await this.ensureInitialized();
    if (!queryText.trim()) return [];
    if (this.ftsReady) {
      try {
        let search = this.table.search(queryText, "fts").limit(Math.max(limit * 5, 20));
        if (scopeFilter?.length) {
          const condition = scopeFilter.map((scope) => `scope = '${escapeSql(scope)}'`).join(" OR ");
          search = search.where(condition);
        }
        const rows = await search.toArray();
        return rows
          .map((row) => ({
            item: normalizeEntry(row),
            score: Number(row._score ? 1 / (1 + Math.exp(-Number(row._score) / 5)) : 0.5)
          }))
          .slice(0, limit);
      } catch {
        // fall through
      }
    }

    const normalizedQuery = queryText.toLowerCase();
    const rows = await this.list(scopeFilter, 10_000, 0);
    return rows
      .filter((row) => row.text.toLowerCase().includes(normalizedQuery))
      .map((row) => ({
        item: row,
        score: 0.75
      }))
      .slice(0, limit);
  }
}

export function resolveDbPath(configPath, configuredPath) {
  if (path.isAbsolute(configuredPath)) return configuredPath;
  return path.resolve(path.dirname(configPath), configuredPath);
}
