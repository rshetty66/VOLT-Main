import { describe, expect, it } from "vitest";
import { isPlainConversation, toChatMessages, toResponsesItems } from "../server/providerMessages";

const TOOL_USE = { type: "tool_use", id: "toolu_1", name: "apqc_benchmark", input: { kpi: "close" } };
const TOOL_RESULT = { type: "tool_result", tool_use_id: "toolu_1", content: "p50: 12 days" };
const THINKING = { type: "thinking", thinking: "hidden reasoning" };

describe("isPlainConversation", () => {
  it("is true for a single string message (the specialist brief path)", () => {
    expect(isPlainConversation([{ role: "user", content: "Assess the close process." }])).toBe(true);
    expect(isPlainConversation([])).toBe(true);
  });
  it("is false once the conversation has turns or block content", () => {
    expect(isPlainConversation([
      { role: "user", content: "first" },
      { role: "assistant", content: [{ type: "text", text: "answer" }] },
      { role: "user", content: "follow-up" },
    ])).toBe(false);
    expect(isPlainConversation([{ role: "user", content: [{ type: "text", text: "x" }, THINKING] }])).toBe(false);
  });
});

describe("toResponsesItems", () => {
  it("maps text turns to role messages in order", () => {
    const items = toResponsesItems([
      { role: "user", content: "What is our close cycle?" },
      { role: "assistant", content: [{ type: "text", text: "Twelve days." }] },
      { role: "user", content: "Halve it." },
    ]);
    expect(items).toEqual([
      { role: "user", content: "What is our close cycle?" },
      { role: "assistant", content: "Twelve days." },
      { role: "user", content: "Halve it." },
    ]);
  });
  it("maps tool use and results to function_call pairs and drops thinking", () => {
    const items = toResponsesItems([
      { role: "user", content: [{ type: "text", text: "benchmark the close" }] },
      { role: "assistant", content: [THINKING, TOOL_USE, { type: "text", text: "Checking APQC." }] },
      { role: "user", content: [TOOL_RESULT] },
    ]);
    expect(items).toEqual([
      { role: "user", content: "benchmark the close" },
      { type: "function_call", call_id: "toolu_1", name: "apqc_benchmark", arguments: '{"kpi":"close"}' },
      { role: "assistant", content: "Checking APQC." },
      { type: "function_call_output", call_id: "toolu_1", output: "p50: 12 days" },
    ]);
  });
  it("reads tool results whose content is block arrays", () => {
    const items = toResponsesItems([{ role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "result text" }] }] }]);
    expect(items).toEqual([{ type: "function_call_output", call_id: "t1", output: "result text" }]);
  });
});

describe("toChatMessages", () => {
  it("maps text turns and keeps tool calls on one assistant message", () => {
    const msgs = toChatMessages([
      { role: "user", content: "benchmark the close" },
      { role: "assistant", content: [{ type: "text", text: "Checking APQC." }, TOOL_USE] },
      { role: "user", content: [TOOL_RESULT] },
      { role: "assistant", content: [{ type: "text", text: "Median is 12 days." }] },
    ]);
    expect(msgs).toEqual([
      { role: "user", content: "benchmark the close" },
      { role: "assistant", content: "Checking APQC.", tool_calls: [{ id: "toolu_1", type: "function", function: { name: "apqc_benchmark", arguments: '{"kpi":"close"}' } }] },
      { role: "tool", tool_call_id: "toolu_1", content: "p50: 12 days" },
      { role: "assistant", content: "Median is 12 days." },
    ]);
  });
  it("emits an assistant message with null content when a turn only calls tools", () => {
    const msgs = toChatMessages([
      { role: "assistant", content: [TOOL_USE] },
      { role: "user", content: [TOOL_RESULT] },
    ]);
    expect(msgs).toEqual([
      { role: "assistant", content: null, tool_calls: [expect.objectContaining({ id: "toolu_1" })] },
      { role: "tool", tool_call_id: "toolu_1", content: "p50: 12 days" },
    ]);
  });
  it("never emits empty assistant turns", () => {
    const msgs = toChatMessages([{ role: "assistant", content: [THINKING] }, { role: "user", content: "go on" }]);
    expect(msgs).toEqual([{ role: "user", content: "go on" }]);
  });
});
