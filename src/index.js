const DEFAULT_MODEL = "openai/gpt-oss-120b";
const ALLOWED_MODELS = new Set(["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]);
const SEARCH_MODELS = new Set(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};
const MAX_MESSAGES = 22;
const MAX_MESSAGE_LENGTH = 12000;
const MAX_IMAGE_LENGTH = 4_500_000;
const REQUEST_TIMEOUT_MS = 45_000;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

function validateMessages(input) {
  if (!Array.isArray(input) || input.length < 1) {
    throw new Error("لم تصل رسائل المحادثة بشكل صحيح. ابدأ محادثة جديدة وحاول مرة ثانية.");
  }
  // Older saved conversations can contain more messages than the current API window.
  const normalized = input.filter(m => m && ["system", "user", "assistant"].includes(m.role) &&
    typeof m.content === "string" && m.content.length <= MAX_MESSAGE_LENGTH);
  if (!normalized.length) throw new Error("ماكو رسائل نصية صالحة لإرسالها.");
  const system = normalized.find(m => m.role === "system");
  const recent = normalized.filter(m => m.role !== "system").slice(-(system ? MAX_MESSAGES - 1 : MAX_MESSAGES));
  return [...(system ? [system] : []), ...recent].map(m => ({ role: m.role, content: m.content }));
}

async function handleChat(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const apiKey = env.GROQ_API_KEY?.trim();
  if (!apiKey) return json({ error: "لم يتم إعداد مفتاح خدمة الذكاء الاصطناعي في Cloudflare." }, 503);

  let body;
  try { body = await request.json(); }
  catch { return json({ error: "تعذر قراءة الطلب. حدّث الصفحة وحاول مرة ثانية." }, 400); }

  try {
    let model = ALLOWED_MODELS.has(body?.model) ? body.model : DEFAULT_MODEL;
    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const lastUserText = [...rawMessages].reverse().find(m => m?.role === "user" && typeof m.content === "string")?.content || "";
    const freshInfoPattern = /(باجر|غدا|غداً|اليوم|حاليا|حالياً|الآن|هسه|طقس|الجو|درجة الحرارة|حرارة|عطلة|عطله|دوام|إغلاق|اغلاق|آخر الأخبار|اخر الاخبار|آخر تحديث|احدث|سعر اليوم|أسعار اليوم|مباشر|current|latest|today|tomorrow|right now|weather|temperature|forecast|breaking news|live price)/i;
    const wantsSearch = body?.webSearch === true || freshInfoPattern.test(lastUserText);
    const imageData = typeof body?.imageData === "string" ? body.imageData : "";
    const messages = validateMessages(rawMessages);

    if (imageData) {
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(imageData) || imageData.length > MAX_IMAGE_LENGTH) {
        return json({ error: "الصورة غير صالحة أو حجمها كبير. استخدم صورة أصغر من 3 ميغابايت." }, 400);
      }
      model = "qwen/qwen3.8-27b";
      let lastUser = -1;
      for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") { lastUser = i; break; }
      if (lastUser < 0) return json({ error: "أرسل سؤالاً مع الصورة حتى أتمكن من تحليلها." }, 400);
      messages[lastUser] = { role: "user", content: [
        { type: "text", text: messages[lastUser].content },
        { type: "image_url", image_url: { url: imageData } }
      ]};
    } else if (wantsSearch && !SEARCH_MODELS.has(model)) {
      model = DEFAULT_MODEL;
    }

    const requestMessages = wantsSearch ? [
      ...messages.slice(0, 1),
      { role: "system", content: "هذا السؤال يعتمد على معلومات حديثة أو آنية. استخدم أداة browser_search فعلياً قبل الإجابة، ولا تعتمد على معلوماتك القديمة أو تخمّن. إذا لم تجد مصدراً موثوقاً أو لم تنجح عملية البحث، صرّح بذلك بوضوح ولا تختلق نتائج. اذكر تاريخ المعلومة ومصادرها عندما تكون متاحة." },
      ...messages.slice(1)
    ] : messages;

    const payload = { model, messages: requestMessages, temperature: wantsSearch ? 0.3 : 0.6, max_completion_tokens: 2048 };
    if (SEARCH_MODELS.has(model)) payload.reasoning_effort = body?.deepThink === true ? "high" : "medium";
    if (wantsSearch && SEARCH_MODELS.has(model)) {
      payload.tools = [{ type: "browser_search" }];
      payload.tool_choice = "auto";
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let upstream;
    try {
      upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    } catch (error) {
      if (error?.name === "AbortError") return json({ error: "تأخر مزود الذكاء الاصطناعي أكثر من اللازم. حاول مرة ثانية." }, 504);
      return json({ error: "تعذر الاتصال بمزود الذكاء الاصطناعي. تحقق من اتصال الخادم وحاول مجدداً." }, 502);
    } finally { clearTimeout(timeout); }

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      if (upstream.status === 401) return json({ error: "مفتاح Groq غير صالح أو تم إلغاؤه. حدّث GROQ_API_KEY في إعدادات Cloudflare." }, 401);
      if (upstream.status === 429) return json({ error: "وصلت الخدمة إلى حد الطلبات مؤقتاً. انتظر قليلاً ثم حاول مجدداً." }, 429);
      return json({ error: result?.error?.message || "تعذر الوصول إلى مزود الذكاء الاصطناعي." }, upstream.status);
    }
    const reply = result?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) return json({ error: "لم يصل رد نصي صالح من مزود الذكاء الاصطناعي." }, 502);
    return json({ reply, model: result.model || model, searched: wantsSearch && SEARCH_MODELS.has(model), usedVision: Boolean(imageData) });
  } catch (error) {
    return json({ error: error.message || "حدث خطأ داخلي أثناء معالجة الطلب." }, 400);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/chat") return handleChat(request, env);
    return env.ASSETS.fetch(request);
  }
};
