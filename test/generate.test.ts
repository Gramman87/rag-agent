import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { generateAnswer, type Chunk } from "../lib/rag";

const chunks: Chunk[] = [{ id: "c", docId: "d", docTitle: "T", source: "S", text: "Rate limits are 100 per minute." }];

// The real SDK runs against a stubbed fetch, so requests are really built and nothing is sent.
function reply(stopReason: string, ...content: object[]) {
  return mock.method(globalThis, "fetch", async () =>
    Response.json({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      content,
      stop_reason: stopReason,
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    })
  );
}

describe("generateAnswer", () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-key";
  });
  afterEach(() => {
    mock.restoreAll();
    delete process.env.ANTHROPIC_API_KEY;
  });

  it("reads the answer by block type, skipping thinking, and sends the expected request", async () => {
    const fetchMock = reply(
      "end_turn",
      { type: "thinking", thinking: "", signature: "sig" },
      { type: "text", text: "100 per minute [1]." }
    );
    assert.equal(await generateAnswer("rate limits?", chunks), "100 per minute [1].");

    const [, init] = fetchMock.mock.calls[0].arguments as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    assert.equal(body.model, "claude-haiku-5-5");
    assert.deepEqual(body.output_config, { effort: "low" });
    assert.ok(!("temperature" in body) && !("thinking" in body));
  });

  it("throws on a refusal so the route can show passages instead", async () => {
    reply("refusal");
    await assert.rejects(generateAnswer("q", chunks), /declined/);
  });

  it("throws when thinking used the whole cap and no text came back", async () => {
    reply("max_tokens", { type: "thinking", thinking: "", signature: "sig" });
    await assert.rejects(generateAnswer("q", chunks), /max_tokens/);
  });
});
