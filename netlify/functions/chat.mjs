
const DEFAULT_MODEL = "openai/gpt-oss-120b";

const ALLOWED_MODELS = new Set([
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b"
]);

export default async (request) => {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };

  if (request.method !== "POST") {
    return new Response(JSON.stringify({
      error: "Method not allowed"
    }), { status: 405, headers });
  }

  const apiKey = process.env.GROQ_API_KEY?.trim();

  if (!apiKey) {
    return new Response(JSON.stringify({
      error: "لم يتم إعداد GROQ_API_KEY في إعدادات Netlify بعد."
    }), { status: 503, headers });
  }

  try {
    const body = await request.json();

    const model = ALLOWED_MODELS.has(body.model)
      ? body.model
      : DEFAULT_MODEL;

    if (
      !Array.isArray(body.messages) ||
      body.messages.length < 1 ||
      body.messages.length > 22
    ) {
      return new Response(JSON.stringify({
        error: "صيغة المحادثة غير صالحة."
      }), { status: 400, headers });
    }

    const messages = body.messages.map((m) => {
      if (
        !m ||
        !["system", "user", "assistant"].includes(m.role) ||
        typeof m.content !== "string" ||
        m.content.length > 12000
      ) {
        throw new Error("رسالة غير صالحة أو طويلة جداً.");
      }

      return {
        role: m.role,
        content: m.content
      };
    });

    const upstream = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.7,
          max_tokens: 1024
        })
      }
    );

    const result = await upstream.json().catch(() => ({}));

    if (!upstream.ok) {
      const message =
        result?.error?.message ||
        "تعذر الوصول إلى مزود الذكاء الاصطناعي.";

      return new Response(JSON.stringify({
        error: message
      }), { status: upstream.status, headers });
    }

    const reply = result?.choices?.[0]?.message?.content;

    if (typeof reply !== "string") {
      return new Response(JSON.stringify({
        error: "لم يصل رد صالح من مزود الذكاء الاصطناعي."
      }), { status: 502, headers });
    }

    return new Response(JSON.stringify({ reply }), {
      status: 200,
      headers
    });

  } catch (error) {
    return new Response(JSON.stringify({
      error: error.message || "حدث خطأ داخلي."
    }), { status: 400, headers });
  }
};
