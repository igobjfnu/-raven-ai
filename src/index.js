const DEFAULT_MODEL = "openai/gpt-oss-120b";

const ALLOWED_MODELS = new Set([
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b"
]);

const SEARCH_MODELS = new Set([
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b"
]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function handleChat(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const apiKey = env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return json({ error: "لم يتم إعداد مفتاح خدمة الذكاء الاصطناعي في Cloudflare." }, 503);
  }

  try {
    const body = await request.json();
    let model = ALLOWED_MODELS.has(body.model) ? body.model : DEFAULT_MODEL;
    const lastUserText = Array.isArray(body.messages)
      ? [...body.messages].reverse().find((m) => m?.role === "user" && typeof m.content === "string")?.content || ""
      : "";
    const freshInfoPattern = /(باجر|غدا|غداً|اليوم|حاليا|حالياً|الآن|هسه|طقس|الجو|درجة الحرارة|حرارة|عطلة|عطله|دوام|إغلاق|اغلاق|آخر الأخبار|اخر الاخبار|آخر تحديث|احدث|سعر اليوم|أسعار اليوم|مباشر|current|latest|today|tomorrow|right now|weather|temperature|forecast|breaking news|live price)/i;
    const wantsSearch = body.webSearch === true || freshInfoPattern.test(lastUserText);
    const imageData = typeof body.imageData === "string" ? body.imageData : "";

    if (imageData) {
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(imageData) || imageData.length > 4_500_000) {
        return json({ error: "الصورة غير صالحة أو حجمها كبير. استخدم صورة أصغر من 3 ميغابايت." }, 400);
      }
      model = "qwen/qwen3.8-27b";
    } else if (wantsSearch && !SEARCH_MODELS.has(model)) {
      model = DEFAULT_MODEL;
    }

    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 22) {
      return json({ error: "صيغة المحادثة غير صالحة." }, 400);
    }

    const messages = body.messages.map((m) => {
      if (!m || !["system", "user", "assistant"].includes(m.role)) {
        throw new Error("رسالة غير صالحة.");
      }
      if (typeof m.content !== "string" || m.content.length > 12000) {
        throw new Error("الرسالة غير صالحة أو طويلة جداً.");
      }
      return { role: m.role, content: m.content };
    });

    if (imageData) {
      let lastUser = -1;
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].role === "user") {
          lastUser = i;
          break;
        }
      }
      if (lastUser < 0) {
        return json({ error: "أرسل سؤالاً مع الصورة حتى أتمكن من تحليلها." }, 400);
      }
      messages[lastUser] = {
        role: "user",
        content: [
          { type: "text", text: messages[lastUser].content },
          { type: "image_url", image_url: { url: imageData } }
        ]
      };
    }

    const requestMessages = wantsSearch
      ? [
          ...messages.slice(0, 1),
          {
            role: "system",
            content: "هذا السؤال يعتمد على معلومات حديثة أو آنية. استخدم أداة browser_search فعلياً قبل الإجابة، ولا تعتمد على معلوماتك القديمة أو تخمّن. إذا لم تجد مصدراً موثوقاً أو لم تنجح عملية البحث، صرّح بذلك بوضوح ولا تختلق نتائج. اذكر تاريخ المعلومة ومصادرها عندما تكون متاحة."
          },
          ...messages.slice(1)
        ]
      : messages;

    const payload = {
      model,
      messages: requestMessages,
      temperature: wantsSearch ? 0.3 : 0.6,
      max_completion_tokens: 2048
    };

    if (model === "openai/gpt-oss-120b" || model === "openai/gpt-oss-20b") {
      payload.reasoning_effort = body.deepThink === true ? "high" : "medium";
    }
    if (wantsSearch && SEARCH_MODELS.has(model)) {
      payload.tools = [{ type: "browser_search" }];
      payload.tool_choice = "required";
    }

    const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    });

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      if (upstream.status === 401) {
        return json({ error: "مفتاح Groq غير صالح أو تم إلغاؤه. حدّث GROQ_API_KEY في إعدادات Cloudflare." }, 401);
      }
      const message = result?.error?.message || "تعذر الوصول إلى مزود الذكاء الاصطناعي.";
      return json({ error: message }, upstream.status);
    }

    const reply = result?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      return json({ error: "لم يصل رد نصي صالح من مزود الذكاء الاصطناعي." }, 502);
    }

    return json({
      reply,
      model: result.model || model,
      searched: wantsSearch && SEARCH_MODELS.has(model),
      usedVision: Boolean(imageData)
    });
  } catch (error) {
    return json({ error: error.message || "حدث خطأ داخلي." }, 400);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/chat") {
      return handleChat(request, env);
    }
    return env.ASSETS.fetch(request);
  }
};
