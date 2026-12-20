// Edge Function: calls the Claude API on behalf of signed-in members.
// The API key lives only in this function's secrets (ANTHROPIC_API_KEY), never in the browser.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const MEDIA = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  // Only people on the members allowlist may spend API credit.
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: ok, error: authErr } = await sb.rpc("is_member");
  if (authErr || ok !== true) return json({ error: "forbidden" }, 403);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "no_key" }, 503);

  let body: { prompt?: unknown; images?: unknown; webSearch?: unknown };
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }

  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  if (!prompt || prompt.length > 20000) return json({ error: "bad_request" }, 400);

  const imgs = Array.isArray(body.images) ? body.images.slice(0, 3) : [];
  const content: unknown[] = [];
  for (const im of imgs as { media_type?: string; data?: string }[]) {
    if (!im || !MEDIA.has(String(im.media_type)) || typeof im.data !== "string" || im.data.length > 8_000_000) {
      return json({ error: "bad_image" }, 400);
    }
    content.push({ type: "image", source: { type: "base64", media_type: im.media_type, data: im.data } });
  }
  content.push({ type: "text", text: prompt });

  const messages: { role: string; content: unknown }[] = [{ role: "user", content }];
  const payload: Record<string, unknown> = {
    model: Deno.env.get("CLAUDE_MODEL") ?? "claude-sonnet-5-5",
    max_tokens: 2048,
    messages,
  };
  if (body.webSearch === true) {
    payload.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }];
  }

  let text = "";
  for (let turn = 0; turn < 4; turn++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!r.ok) {
      const detail = (await r.text()).slice(0, 400);
      console.error("anthropic error", r.status, detail);
      const code = r.status === 429 ? "rate_limited" : r.status === 401 ? "bad_key" : "upstream";
      return json({ error: code, status: r.status }, r.status === 429 ? 429 : 502);
    }
    const data = await r.json();
    text += (data.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("");
    if (data.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: data.content });
      continue;
    }
    break;
  }
  return json({ text });
});
