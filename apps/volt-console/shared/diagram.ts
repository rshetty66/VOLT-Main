/** Pulls the first JSON object out of model text (it may arrive fenced). */
export function extractJson(text: string): unknown {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("The model did not return a diagram.");
  try { return JSON.parse(text.slice(a, b + 1)); } catch { throw new Error("The model's diagram could not be read. Try again."); }
}
