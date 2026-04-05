function normalizeBaseURL(baseURL) {
  return String(baseURL || "").replace(/\/+$/, "");
}

async function requestEmbeddings(config, texts, options = {}) {
  const body = {
    model: config.model,
    input: texts,
    ...options
  };

  if (config.dimensions !== undefined) {
    body.dimensions = config.dimensions;
  }

  const response = await fetch(`${normalizeBaseURL(config.baseURL)}/embeddings`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`OpenAI-compatible embedding request failed: ${response.status} ${detail}`);
  }

  const payload = await response.json();
  if (!Array.isArray(payload?.data)) {
    throw new Error("OpenAI-compatible embedding response missing data array");
  }

  return payload.data.map((entry) => entry.embedding);
}

export function createOpenAICompatibleEmbeddingProvider(config) {
  return {
    name: "openai-compatible",
    async embedQuery(texts) {
      return requestEmbeddings(config, texts, config.queryOptions);
    },
    async embedDocument(texts) {
      return requestEmbeddings(config, texts, config.documentOptions);
    },
    dimensions() {
      return config.dimensions;
    },
    async healthcheck() {
      await requestEmbeddings(config, ["healthcheck"], config.queryOptions);
      return {
        ok: true,
        provider: "openai-compatible",
        baseURL: config.baseURL,
        model: config.model
      };
    }
  };
}
