const MODELS = {
  groq: "openai/gpt-oss-120b",
  gemini: "gemini-3.8-flash",
  geminiImage: "gemini-3.1-flash-image",
  groqVision: "meta-llama/llama-4-scout-17b-16e-instruct"
};
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Vary": "Origin"
};
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
const apiKey = (provider, env) => {
  const name = provider === "gemini" ? "GEMINI_API_KEY" : "GROQ_API_KEY";
  return env[name]?.trim() || "";
};
const modelFor = (provider, env) => provider === "gemini"
  ? (env.GEMINI_MODEL?.trim() || MODELS.gemini)
  : (env.GROQ_MODEL?.trim() || MODELS.groq);

function friendlyProviderError(provider, status) {
  const publicName = provider === "Gemini" ? "Nova1" : "Nova2";
  if (status === 429) return "وصل " + publicName + " إلى حد الاستخدام المتاح حالياً. جرّب لاحقاً أو استخدم الوضع التلقائي.";
  if (status === 503 || status === 502) return publicName + " مشغول حالياً أو غير متاح مؤقتاً. جرّب الوضع التلقائي أو أعد المحاولة لاحقاً.";
  if (status === 401 || status === 403) return "تعذر الاتصال بـ " + publicName + ". راجع إعدادات الخدمة على الخادم.";
  return "تعذر إكمال الطلب عبر " + publicName + " (رمز " + status + "). جرّب الوضع التلقائي أو أعد المحاولة لاحقاً.";
}

function normalizeMessages(input) {
  if (!Array.isArray(input) || !input.length) throw new Error("لم تصل رسائل المحادثة بشكل صحيح.");
  const valid = input.filter(m => m && ["system", "user", "assistant"].includes(m.role) &&
    typeof m.content === "string" && m.content.trim());
  if (!valid.length) throw new Error("ماكو رسائل نصية صالحة لإرسالها.");

  // Bound the complete prompt, not just each message, to avoid oversized provider requests (HTTP 413).
  const system = valid.find(m => m.role === "system");
  const systemText = system ? system.content.slice(0, 5000) : "";
  const history = valid.filter(m => m.role !== "system").slice(-22);
  const maxTotalChars = 26000;
  const maxLatestChars = 12000;
  const output = [];
  let remaining = maxTotalChars - systemText.length;

  for (let i = history.length - 1; i >= 0 && remaining > 0; i--) {
    const message = history[i];
    const perMessageLimit = i === history.length - 1 ? maxLatestChars : 7000;
    const content = message.content.slice(-Math.min(perMessageLimit, remaining));
    if (!content.trim()) continue;
    output.unshift({ role: message.role, content });
    remaining -= content.length;
  }

  if (!output.length) throw new Error("رسالة المحادثة فارغة بعد اختصار السياق.");
  return [...(systemText ? [{ role: "system", content: systemText }] : []), ...output];
}

function classifyTask(text, imageData) {
  if (imageData) return "vision";
  if (/((اريد|أريد|سوي|سويلي|اعمل|أنشئ|انشئ|صمم|صمّم|ولد|ولّد|ارسم|generate|create|make).{0,35}(شعار|صورة|بوستر|خلفية|logo|image|poster|wallpaper)|(شعار|صورة|بوستر|خلفية|logo|image|poster|wallpaper).{0,25}(صمم|ارسم|انشئ|أنشئ|سوي|ولد))/i.test(text)) return "image";
  if (/(برمج|كود|برنامج|تطبيق|موقع|debug|refactor|write code|software engineer|coding)/i.test(text)) return "coding";
  if (/(مقال|موضوع تعبير|اكتب تقرير|تقرير عن|essay|article|blog post|research paper)/i.test(text)) return "writing";
  if (/(ابحث|آخر الأخبار|اخر الاخبار|مصادر حديثة|latest|search the web|current news)/i.test(text)) return "research";
  if (/(افكار|أفكار|عصف ذهني|ابتكر|اقتراحات ابداعية|brainstorm|creative ideas)/i.test(text)) return "creative";
  if (/(حلل|حلّل|قارن|خطة استراتيجية|تحليل مفصل|analyze|compare|strategy)/i.test(text)) return "analysis";
  return "chat";
}

function providerOrder(task, mode) {
  if (mode === "gemini") return ["gemini"];
  if (mode === "groq") return ["groq"];
  // Gemini is preferred for vision because its image input is handled as native inline data.
  const preferred = ["writing", "image", "creative", "analysis", "vision"].includes(task) ? "gemini" : "groq";
  return [preferred, preferred === "gemini" ? "groq" : "gemini"];
}

async function searchWeb(query, env) {
  if (!env.AI || typeof env.AI.websearch !== "function") {
    throw new Error("البحث المباشر غير مفعّل على الخادم بعد. يلزم تفعيل Workers AI binding وAI Gateway في Cloudflare.");
  }
  const response = await env.AI.websearch({
    gatewayId: env.CF_AI_GATEWAY_ID?.trim() || "default",
    query: String(query || "").slice(0, 1024),
    provider: env.WEB_SEARCH_PROVIDER?.trim() || "exa",
    limit: 5
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("تعذر تنفيذ البحث المباشر حالياً.");
  const items = Array.isArray(data.items) ? data.items : Array.isArray(data.results) ? data.results : [];
  return items.filter(item => typeof item.url === "string" && /^https?:\/\//i.test(item.url))
    .slice(0, 5)
    .map(item => ({
      title: String(item.title || "مصدر").slice(0, 180),
      url: item.url,
      description: String(item.description || item.snippet || "").slice(0, 1200),
      date: item.last_modified || item.lastModified || item.publishedDate || item.date || ""
    }));
}

function addModeInstructions(messages, { deepThink, studyMode, codingMode, sources, searchError }) {
  const instructions = [];
  if (codingMode) instructions.push(
    "أنت الآن في محادثة مخصصة للبرمجة. تصرّف كمهندس برمجيات خبير: افهم المتطلبات قبل اقتراح التغيير، افحص الأخطاء والأسباب الجذرية، وقدّم حلولاً عملية كاملة قابلة للتشغيل. حافظ على بنية المشروع والميزات الموجودة، ولا تدّعِ اختبار أو تشغيل كود لم يتم اختباره. عند تعديل مشروع قائم، افحص الملفات المتاحة واذكر الملفات التي تغيرت وأي اختبارات لازمة. اشرح بالعربية الواضحة، واكتب الكود باتجاهه الصحيح."
  );
  if (studyMode === "doctor") instructions.push(
    "أنت الآن في وضع دكتور جامعي: اشرح بمستوى أكاديمي واضح ومنظم، عرّف المصطلحات، ابدأ بالأساسيات ثم انتقل للتفاصيل، استخدم أمثلة تعليمية، واختم بملخص وأسئلة تدريبية عند ملاءمة السؤال. لا تخترع منهج جامعة أو مقرر؛ اطلب اسم الجامعة أو صورة المنهج إذا كان ذلك ضرورياً."
  );
  if (deepThink) instructions.push(
    "استخدم نمط التفكير الدقيق: تحقق من الافتراضات، افحص الحسابات والحقائق، وضّح عدم اليقين والقيود، ثم قدّم النتيجة وأسبابها بإيجاز. لا تكشف سلسلة التفكير الداخلية."
  );
  if (sources?.length) {
    const sourceText = sources.map((s, i) => (i + 1) + ". " + s.title + "\nURL: " + s.url + "\n" + s.description + (s.date ? "\nDate: " + s.date : "")).join("\n\n");
    instructions.push(
      "استخدم نتائج البحث التالية كمصادر خارجية. أعطِ الأولوية للمصادر الرسمية والجهات الأصلية، وقارن بين مصدرين مستقلين على الأقل عندما يكون الموضوع خبراً مهماً. لا تعتبر نتيجة البحث ضماناً للصحة، ولا تضف معلومات غير مدعومة. ميّز بين الوقائع المؤكدة والادعاءات، وإذا كانت النتائج متعارضة أو غير كافية فاذكر ذلك بوضوح. أدرج روابط المصادر ذات الصلة في الإجابة ولا تخترع روابط.\n\nنتائج البحث:\n" + sourceText
    );
  }
  if (searchError) instructions.push(
    "حاول المستخدم الحصول على معلومات حديثة، لكن خدمة البحث المباشر لم تعمل: " + searchError +
    ". لا تدّعِ أنك بحثت أو تحققت من الإنترنت، ولا تخمّن الطقس أو الأخبار أو الأسعار أو الأحداث الحالية. أجب فقط عن الجزء العام الذي تعرفه، وصرّح بوضوح أن البيانات الحية لم تُتحقق بسبب تعطل البحث."
  );
  if (instructions.length) {
    const systemIndex = messages.findIndex(message => message.role === "system");
    if (systemIndex >= 0) {
      messages[systemIndex] = {
        ...messages[systemIndex],
        content: instructions.join("\n\n") + "\n\n" + messages[systemIndex].content
      };
    } else {
      messages.unshift({ role: "system", content: instructions.join("\n\n") });
    }
  }
  return messages;
}

async function fetchWithTimeout(url, options, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(messages, env, imageData = "") {
  const key = apiKey("gemini", env);
  if (!key) throw new Error("خدمة Nova1 غير مهيأة على الخادم حالياً.");
  const model = imageData ? (env.GEMINI_VISION_MODEL?.trim() || MODELS.gemini) : modelFor("gemini", env);
  const system = messages.find(m => m.role === "system")?.content;
  const history = messages.filter(m => m.role !== "system");
  const contents = history.map((m, index) => {
    const isLast = index === history.length - 1;
    const parts = [{ text: m.content }];
    if (isLast && imageData) {
      const match = imageData.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([\s\S]+)$/i);
      if (!match) throw new Error("صيغة الصورة غير مدعومة.");
      parts.push({ inlineData: { mimeType: match[1].replace("image/jpg", "image/jpeg"), data: match[2] } });
    }
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
  const payload = {
    contents,
    generationConfig: { temperature: 0.6, maxOutputTokens: 4096 }
  };
  if (system) payload.systemInstruction = { parts: [{ text: system }] };
  const response = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
    { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(payload) }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(friendlyProviderError("Gemini", response.status));
    error.status = response.status;
    throw error;
  }
  const parts = data.candidates?.[0]?.content?.parts || [];
  const reply = parts.filter(p => typeof p.text === "string").map(p => p.text).join("\n").trim();
  if (!reply) throw new Error("Gemini لم يرجع نصاً صالحاً.");
  return { reply, provider: "Gemini", model: data.modelVersion || model };
}

async function callGroq(messages, env, imageData = "") {
  const key = apiKey("groq", env);
  if (!key) throw new Error("خدمة Nova2 غير مهيأة على الخادم حالياً.");
  const model = imageData ? (env.GROQ_VISION_MODEL?.trim() || MODELS.groqVision) : modelFor("groq", env);
  let requestMessages = messages;
  if (imageData) {
    const lastUser = [...messages].map((m, i) => ({ m, i })).reverse().find(x => x.m.role === "user");
    if (!lastUser) throw new Error("أرسل سؤالاً مع الصورة حتى أتمكن من تحليلها.");
    requestMessages = messages.map((m, i) => i === lastUser.i ? {
      role: "user",
      content: [{ type: "text", text: m.content }, { type: "image_url", image_url: { url: imageData } }]
    } : m);
  }
  const response = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({ model, messages: requestMessages, temperature: 0.6, max_completion_tokens: 3000 })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(friendlyProviderError("Groq", response.status));
    error.status = response.status;
    throw error;
  }
  const reply = data.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw new Error("Groq لم يرجع نصاً صالحاً.");
  return { reply, provider: imageData ? "Groq Vision" : "Groq", model: data.model || model };
}

async function generateGeminiImage(prompt, env) {
  const key = apiKey("gemini", env);
  if (!key) return json({ error: "خدمة إنشاء الصور عبر Nova1 غير مهيأة على الخادم حالياً." }, 503);
  const model = env.GEMINI_IMAGE_MODEL?.trim() || MODELS.geminiImage;
  const response = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
      })
    },
    90000
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return json({ error: friendlyProviderError("Gemini", response.status), provider: "Gemini Image", task: "image" }, response.status);
  const parts = data.candidates?.[0]?.content?.parts || [];
  const image = parts.find(p => p.inlineData?.data);
  if (!image) {
    const explanation = parts.filter(p => p.text).map(p => p.text).join("\n");
    return json({ error: explanation || "Gemini لم يرجع صورة. قد لا يكون نموذج الصور متاحاً لمفتاحك حالياً." }, 502);
  }
  const mime = image.inlineData.mimeType || "image/png";
  const reply = parts.filter(p => p.text).map(p => p.text).join("\n").trim() || "تم إنشاء الصورة بواسطة Gemini.";
  return json({ reply, generatedImage: "data:" + mime + ";base64," + image.inlineData.data, provider: "Nova1", task: "image" });
}

async function verifyFirebaseAuth(request, env) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return { ok: false, response: json({ error: "يرجى تسجيل الدخول أولاً.", retryable: false }, 401) };
  const projectId = (env.FIREBASE_PROJECT_ID || "gen-lang-client-0559995278").trim();
  try {
    const response = await fetchWithTimeout("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(match[1]), { method: "GET" }, 10000);
    const claims = await response.json().catch(() => ({}));
    const now = Math.floor(Date.now() / 1000);
    if (!response.ok || claims.aud !== projectId || claims.iss !== "https://securetoken.google.com/" + projectId ||
        !claims.sub || Number(claims.exp) <= now) {
      return { ok: false, response: json({ error: "انتهت جلسة تسجيل الدخول. سجّل الدخول من جديد.", retryable: false }, 401) };
    }
    return { ok: true, uid: claims.user_id || claims.sub };
  } catch {
    return { ok: false, response: json({ error: "تعذر التحقق من جلسة تسجيل الدخول حالياً.", retryable: true }, 503) };
  }
}

async function handleChat(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const auth = await verifyFirebaseAuth(request, env);
  if (!auth.ok) return auth.response;
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: "تعذر قراءة الطلب." }, 400); }
  try {
    const raw = Array.isArray(body?.messages) ? body.messages : [];
    const attachments = Array.isArray(body?.attachments) ? body.attachments.slice(0, 6) : [];
    let imageData = typeof body?.imageData === "string" ? body.imageData : "";
    let attachmentContext = "";
    for (const attachment of attachments) {
      if (!attachment || typeof attachment.base64Data !== "string") continue;
      const mime = String(attachment.mimeType || "application/octet-stream").toLowerCase();
      const name = String(attachment.name || "ملف مرفق").slice(0, 160);
      const base64 = attachment.base64Data.replace(/^data:[^,]+,/, "");
      if (mime.startsWith("image/") && !imageData) {
        imageData = "data:" + mime + ";base64," + base64;
      } else if (mime.startsWith("text/") || /\.(txt|md|csv|json|jsonl|xml|html?|css|js|jsx|ts|tsx|py|java|c|cpp|h|cs|go|rs|php|rb|sql|sh|ya?ml|toml|ini|log)$/i.test(name)) {
        try {
          const decoded = new TextDecoder("utf-8").decode(Uint8Array.from(atob(base64), c => c.charCodeAt(0)));
          attachmentContext += "\n\n[محتوى الملف: " + name + "]\n" + decoded.slice(0, 30000);
        } catch {
          attachmentContext += "\n\n[تعذر قراءة الملف النصي: " + name + "]";
        }
      } else {
        return json({ error: "حالياً يدعم الموقع الصور والملفات النصية في المحادثة. الملف " + name + " يحتاج خدمة معالجة إضافية لم تُفعّل بعد.", retryable: false }, 415);
      }
    }
    const messages = normalizeMessages(raw);
    if (attachmentContext) {
      const lastUser = [...messages].reverse().find(m => m.role === "user");
      if (lastUser) lastUser.content += attachmentContext;
    }
    const lastUserText = [...messages].reverse().find(m => m.role === "user")?.content || "";
    if (imageData && (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(imageData) || imageData.length > 4500000)) {
      return json({ error: "الصورة غير صالحة أو حجمها كبير. استخدم صورة أصغر من 3 ميغابايت." }, 400);
    }
    const task = classifyTask(lastUserText, imageData);
    const requestedMode = ["auto", "nova1", "nova2", "gemini", "groq"].includes(body?.providerMode) ? body.providerMode : "auto";
    const mode = requestedMode === "nova1" ? "gemini" : requestedMode === "nova2" ? "groq" : requestedMode;
    const studyMode = body?.studyMode === "doctor" ? "doctor" : "";
    const codingMode = body?.codingMode === true;
    const deepThink = body?.deepThink === true || body?.reasoningMode === "deep";
    let sources = [];
    let searchError = "";
    if (body?.webSearch === true || body?.useWebSearch === true) {
      try {
        sources = await searchWeb(lastUserText || "معلومات حديثة", env);
        if (!sources.length) searchError = "لم يعثر البحث على مصادر قابلة للاستخدام.";
      } catch (error) {
        searchError = error.message || "تعذر البحث المباشر حالياً.";
      }
    }
    if (task === "image") {
      if (mode === "groq") return json({ error: "توليد الصور متاح عبر Nova1 أو الوضع التلقائي." }, 400);
      return generateGeminiImage(lastUserText, env);
    }
    const order = providerOrder(task, mode);
    addModeInstructions(messages, { deepThink, studyMode, codingMode, sources, searchError });
    let lastError;
    for (let index = 0; index < order.length; index++) {
      const provider = order[index];
      if (!apiKey(provider, env)) {
        lastError = new Error(provider === "gemini" ? "مفتاح Gemini غير مضاف." : "مفتاح Groq غير مضاف.");
        continue;
      }
      try {
        const result = provider === "gemini"
          ? await callGemini(messages, env, imageData)
          : await callGroq(messages, env, imageData);
        const payload = {
          text: result.reply,
          done: true,
          provider: provider === "gemini" ? "Nova1" : "Nova2",
          task,
          providerMode: requestedMode === "gemini" ? "nova1" : requestedMode === "groq" ? "nova2" : requestedMode,
          fallback: mode === "auto" && index > 0,
          searched: (body?.webSearch === true || body?.useWebSearch === true) && sources.length > 0,
          searchError,
          sources
        };
        return new Response("data: " + JSON.stringify(payload) + "\n\n", {
          status: 200,
          headers: { ...CORS, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" }
        });
      } catch (error) {
        lastError = error;
        if (mode !== "auto" || (error.status && ![408, 413, 429, 500, 502, 503, 504].includes(error.status))) break;
      }
    }
    return json({ error: lastError?.message || "تعذر الوصول إلى مزود الذكاء الاصطناعي." }, lastError?.status || 502);
  } catch (error) {
    return json({ error: error.message || "حدث خطأ داخلي أثناء معالجة الطلب." }, 400);
  }
}

async function handleTitle(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = await verifyFirebaseAuth(request, env);
  if (!auth.ok) return auth.response;
  let body;
  try { body = await request.json(); } catch { return json({ error: "تعذر قراءة الطلب." }, 400); }
  const firstMessage = String(body?.firstMessage || "").trim().slice(0, 3000);
  if (!firstMessage) return json({ error: "الرسالة الأولى مطلوبة." }, 400);
  const messages = [{ role: "user", content: "اكتب عنواناً قصيراً جداً للمحادثة، من 3 إلى 7 كلمات، دون علامات اقتباس أو شرح. لغة العنوان نفس لغة الرسالة: " + firstMessage }];
  for (const provider of ["groq", "gemini"]) {
    if (!apiKey(provider, env)) continue;
    try {
      const result = provider === "gemini" ? await callGemini(messages, env) : await callGroq(messages, env);
      const title = result.reply.replace(/[\r\n"“”]/g, " ").trim().slice(0, 72);
      if (title) return json({ title });
    } catch {}
  }
  return json({ error: "تعذر إنشاء عنوان المحادثة حالياً." }, 503);
}

async function handleTranscription(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const auth = await verifyFirebaseAuth(request, env);
  if (!auth.ok) return auth.response;
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const key = env.GROQ_API_KEY?.trim();
  if (!key) return json({ error: "لم يتم إعداد مفتاح خدمة الصوت في Cloudflare." }, 503);
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 20 * 1024 * 1024) return json({ error: "التسجيل أكبر من الحد المسموح." }, 413);
  let body;
  try { body = await request.json(); } catch { return json({ error: "تعذر قراءة بيانات التسجيل الصوتي." }, 400); }
  const mimeType = String(body?.mimeType || "audio/webm").toLowerCase();
  const encoded = typeof body?.audioBase64 === "string" ? body.audioBase64.replace(/^data:[^,]+,/, "") : "";
  if (!encoded || encoded.length > 24 * 1024 * 1024) return json({ error: "التسجيل فارغ أو يتجاوز الحد المسموح." }, 413);
  let bytes;
  try { bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0)); } catch { return json({ error: "صيغة التسجيل الصوتي غير صالحة." }, 400); }
  if (bytes.byteLength < 200 || bytes.byteLength > 18 * 1024 * 1024) return json({ error: "التسجيل فارغ أو حجمه كبير." }, 413);
  const audio = new File([bytes], "chatnova-recording", { type: mimeType });
  const upstreamForm = new FormData();
  const extension = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : mimeType.includes("wav") ? "wav" : mimeType.includes("mpeg") || mimeType.includes("mp3") ? "mp3" : "webm";
  upstreamForm.append("file", audio, "chatnova-recording." + extension);
  upstreamForm.append("model", "whisper-large-v3-turbo");
  upstreamForm.append("language", "ar");
  upstreamForm.append("response_format", "json");
  const response = await fetchWithTimeout("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: "Bearer " + key }, body: upstreamForm
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return json({ error: data.error?.message || "تعذر تحويل التسجيل إلى نص." }, response.status);
  const text = typeof data.text === "string" ? data.text.trim() : "";
  if (!text) return json({ error: "ما التقطت كلاماً واضحاً من التسجيل." }, 422);
  return json({ text, model: "whisper-large-v3-turbo", provider: "Groq" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/chat") return handleChat(request, env);
    if (url.pathname === "/api/title") return handleTitle(request, env);
    if (url.pathname === "/api/transcribe") return handleTranscription(request, env);
    return env.ASSETS.fetch(request);
  }
};
