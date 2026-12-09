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

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    ...corsHeaders,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  }
});

const MAX_MESSAGES = 22;
const MAX_MESSAGE_LENGTH = 12000;
const MAX_IMAGE_LENGTH = 4_500_000;
const REQUEST_TIMEOUT_MS = 45_000;

function validateMessages(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_MESSAGES) {
    throw new Error("عدد رسائل المحادثة غير صالح. ابدأ محادثة جديدة إذا كانت طويلة جداً.");
  }

  return input.map((message) => {
    if (!message || !["system", "user", "assistant"].includes(message.role)) {
      throw new Error("تحتوي المحادثة على رسالة غير صالحة.");
    }
    if (typeof message.content !== "string" || message.content.length > MAX_MESSAGE_LENGTH) {
      throw new Error("إحدى الرسائل فارغة أو طويلة جداً.");
    }
    return { role: message.role, content: message.content };
  });
}

export default async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return json({ error: "لم يتم إعداد GROQ_API_KEY في إعدادات الاستضافة." }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "تعذر قراءة الطلب. حدّث الصفحة وحاول مرة ثانية." }, 400);
  }

  try {
    let model = ALLOWED_MODELS.has(body.model) ? body.model : DEFAULT_MODEL;
    const wantsSearch = body.webSearch === true;
    const imageData = typeof body.imageData === "string" ? body.imageData : "";
    const messages = validateMessages(body.messages);

    if (imageData) {
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(imageData) || imageData.length > MAX_IMAGE_LENGTH) {
        return json({ error: "الصورة غير صالحة أو حجمها كبير. استخدم صورة أصغر من 3 ميغابايت." }, 400);
      }
      model = "qwen/qwen3.8-27b";
    } else if (wantsSearch && !SEARCH_MODELS.has(model)) {
      model = DEFAULT_MODEL;
    }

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

    const payload = {
      model,
      messages,
      temperature: 0.6,
      max_completion_tokens: 2048
    };

    if (model === "openai/gpt-oss-120b" || model === "openai/gpt-oss-20b") {
      payload.reasoning_effort = body.deepThink === true ? "high" : "medium";
    }
    if (wantsSearch && SEARCH_MODELS.has(model)) {
      payload.tools = [{ type: "browser_search" }];
      // Let the model decide whether a search tool call is needed.
      // Requiring a tool call on every prompt can turn ordinary questions into API errors.
      payload.tool_choice = "auto";
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let upstream;
    try {
      upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    } catch (error) {
      if (error?.name === "AbortError") {
        return json({ error: "تأخر مزود الذكاء الاصطناعي أكثر من اللازم. حاول مرة ثانية." }, 504);
      }
      return json({ error: "تعذر الاتصال بمزود الذكاء الاصطناعي. تحقق من اتصال الخادم وحاول مجدداً." }, 502);
    } finally {
      clearTimeout(timeout);
    }

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      if (upstream.status === 401) {
        return json({ error: "مفتاح GROQ_API_KEY غير صالح أو تم إلغاؤه. حدّث المفتاح في إعدادات الاستضافة." }, 401);
      }
      if (upstream.status === 429) {
        return json({ error: "وصلت الخدمة إلى حد الطلبات مؤقتاً. انتظر قليلاً ثم حاول مجدداً." }, 429);
      }
      const message = result?.error?.message || "تعذر الوصول إلى مزود الذكاء الاصطناعي.";
      return json({ error: message }, upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502);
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
    return json({ error: error.message || "حدث خطأ أثناء معالجة الطلب." }, 400);
  }
};
