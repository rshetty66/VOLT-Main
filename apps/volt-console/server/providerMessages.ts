/**
 * Conversation conversion: the lead's Anthropic-format message array (the shape the session store and the
 * Claude loop share) into the two shapes the other providers take. The Responses API (GPT, Grok) wants
 * input items - role messages plus function_call / function_call_output pairs; chat completions (Mistral
 * La Plateforme) wants role messages with tool_calls and role:"tool" replies. Thinking blocks carry no
 * meaning outside Claude and are dropped; any other block type falls back to its text, or is skipped.
 */
type AnyBlock = Record<string, any>;
type AnyMessage = { role: string; content: string | AnyBlock[] };

/** The text of a block's content field: a string, or the text blocks joined. */
function blockText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((b) => (b?.type === "text" ? b.text : "")).filter(Boolean).join("\n");
  return "";
}

/** A conversation whose every message is a plain string, so no conversion is needed. */
export function isPlainConversation(messages: AnyMessage[]): boolean {
  return messages.length === 0 || (messages.length <= 1 && typeof messages[0]?.content === "string");
}

/** The lead's messages as Responses API input items, in order. */
export function toResponsesItems(messages: AnyMessage[]): Record<string, unknown>[] {
  const items: Record<string, unknown>[] = [];
  for (const m of messages) {
    if (typeof m.content === "string") {
      if (m.content.trim()) items.push({ role: m.role, content: m.content });
      continue;
    }
    for (const b of m.content) {
      if (b.type === "text" && b.text?.trim()) items.push({ role: m.role, content: b.text });
      else if (b.type === "tool_use") items.push({ type: "function_call", call_id: b.id, name: b.name, arguments: JSON.stringify(b.input ?? {}) });
      else if (b.type === "tool_result") items.push({ type: "function_call_output", call_id: b.tool_use_id, output: blockText(b.content) });
      // thinking, images, and anything provider-specific: dropped
    }
  }
  return items;
}

/** The lead's messages as chat-completions messages. Assistant tool_use blocks in one turn share one message. */
export function toChatMessages(messages: AnyMessage[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  let assistant: { text: string; calls: unknown[] } | null = null;
  const flush = () => {
    if (!assistant) return;
    const msg: Record<string, unknown> = assistant.calls.length
      ? { role: "assistant", content: assistant.text || null, tool_calls: assistant.calls }
      : { role: "assistant", content: assistant.text };
    if (assistant.text || assistant.calls.length) out.push(msg);
    assistant = null;
  };
  for (const m of messages) {
    if (typeof m.content === "string") {
      flush();
      if (m.content.trim()) out.push({ role: m.role, content: m.content });
      continue;
    }
    for (const b of m.content) {
      if (b.type === "text" && b.text?.trim()) {
        if (m.role === "assistant") (assistant ??= { text: "", calls: [] }).text += (assistant.text ? "\n" : "") + b.text;
        else { flush(); out.push({ role: "user", content: b.text }); }
      } else if (b.type === "tool_use" && m.role === "assistant") {
        (assistant ??= { text: "", calls: [] }).calls.push({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } });
      } else if (b.type === "tool_result") {
        flush();
        out.push({ role: "tool", tool_call_id: b.tool_use_id, content: blockText(b.content) });
      }
    }
  }
  flush();
  return out;
}
