import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

import { createOpenAICompatibleEmbeddingProvider } from "../src/index.js";

function withServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("failed to bind test server"));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}/v1`,
        close: () => new Promise((done) => server.close(done))
      });
    });
  });
}

test("openai-compatible provider merges base config with query and document options", async () => {
  const requests = [];
  const server = await withServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests.push({
        url: req.url,
        authorization: req.headers.authorization,
        body: JSON.parse(body)
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        data: [
          { embedding: [0.1, 0.2, 0.3] }
        ]
      }));
    });
  });

  try {
    const provider = createOpenAICompatibleEmbeddingProvider({
      apiKey: "test-key",
      baseURL: server.url,
      model: "text-embedding-3-large",
      dimensions: 3,
      queryOptions: {
        encoding_format: "float",
        task_type: "retrieval.query"
      },
      documentOptions: {
        input_type: "search_document",
        task_type: "retrieval.document"
      }
    });

    const queryVectors = await provider.embedQuery(["project memory"]);
    const docVectors = await provider.embedDocument(["durable decision"]);

    assert.deepEqual(queryVectors, [[0.1, 0.2, 0.3]]);
    assert.deepEqual(docVectors, [[0.1, 0.2, 0.3]]);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, "/v1/embeddings");
    assert.equal(requests[0].authorization, "Bearer test-key");
    assert.equal(requests[0].body.model, "text-embedding-3-large");
    assert.equal(requests[0].body.dimensions, 3);
    assert.equal(requests[0].body.task_type, "retrieval.query");
    assert.equal(requests[0].body.encoding_format, "float");
    assert.equal(requests[1].body.task_type, "retrieval.document");
    assert.equal(requests[1].body.input_type, "search_document");
  } finally {
    await server.close();
  }
});
