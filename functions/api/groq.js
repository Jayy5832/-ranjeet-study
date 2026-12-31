// GitHub path: functions/api/groq.js   (Cloudflare secret: GROQ_API_KEY)
export async function onRequestPost({ request, env }) {
  const fail = (error, status) => Response.json({ error }, { status });
  if (!env.GROQ_API_KEY) return fail("GROQ_API_KEY set नहीं है।", 500);
  try {
    const b = await request.json();
    const topic = String(b.topic || "").trim().slice(0, 200);
    const image = typeof b.image === "string" && b.image.startsWith("data:image/") && b.image.length < 4000000 ? b.image : "";
    const ask = String(b.ask || "").trim().slice(0, 4000);
    if (ask || (b.mode === "ask" && image)) {
      const lang = ["हिंदी", "English", "Hinglish", "संस्कृत", "اردو", "বাংলা"].includes(b.lang) ? b.lang : "हिंदी";
      const text = b.translate
        ? `नीचे के text का ${lang} में अनुवाद करो। सिर्फ़ अनुवाद दो:\n${ask}`
        : `तुम पढ़ाई में मदद करने वाले teacher हो। ${lang} में सही और step-by-step जवाब दो, पक्का न हो तो साफ़ बताओ।\n${ask || "photo का सवाल हल करो।"}`;
      const content = image ? [{ type: "text", text }, { type: "image_url", image_url: { url: image } }] : text;
      let error = "Groq से जवाब नहीं मिला।", status = 502;
      for (const model of image ? ["qwen/qwen3.8-27b", "qwen/qwen3.6-27b"] : ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]) {
        const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.GROQ_API_KEY },
          body: JSON.stringify({ model, messages: [{ role: "user", content }], max_completion_tokens: 3000 })
        });
        const d = await r.json().catch(() => ({}));
        const answer = (d.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        if (r.ok && answer) return Response.json({ answer });
        error = d.error?.message || error; status = r.ok ? 502 : r.status;
      }
      return fail(error, status);
    }
    const num = Math.min(Math.max(+b.num || 5, 1), 10);
    const level = ["Easy", "Moderate", "Tough"].includes(b.level) ? b.level : "UP Exams";
    if (!topic && !image) return fail("Topic लिखें या photo डालें।", 400);
    const prompt = `UP के competitive exams (UPSSSC, UP Police, UPPSC) के स्तर के ${num} MCQ हिंदी में बनाओ। कठिनाई: ${level}। ${image ? "सवाल photo की सामग्री पर हों। " : ""}सवाल अलग-अलग प्रकार के हों: तथ्य, reasoning, गणना, कथन-कारण, मिलान। ${topic ? "Topic: " + topic + "। " : ""}${b.graph !== false && !image ? `यह Data Interpretation (DI) set है: JSON में सबसे ऊपर "chart":{"type":"${["bar","line","pie"].includes(b.chart) ? b.chart : "bar"}","title":"... (काल्पनिक)","labels":[],"values":[]} दो (4-6 धनात्मक संख्याएँ) और सभी ${num} सवाल उसी graph पर हों। ` : ""}हर सवाल का एक ही सही उत्तर हो, गणना जाँचो। seed ${Math.random().toString(36).slice(2, 7)}। सिर्फ़ JSON दो: {"questions":[{"q":"","o":["","","",""],"a":0,"s":"sub-topic","e":"छोटी व्याख्या"}]}`;
    const content = image ? [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: image } }] : prompt;
    // पहला model न चले तो अगला
    const models = image ? ["qwen/qwen3.8-27b", "qwen/qwen3.6-27b"] : ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"];
    let error = "Groq से जवाब नहीं मिला।", status = 502;
    for (const model of models) {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.GROQ_API_KEY },
        body: JSON.stringify({ model, messages: [{ role: "user", content }], max_completion_tokens: 5000, ...(model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}) })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { error = d.error?.message || error; status = r.status; continue; }
      try {
        const t = (d.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "");
        const data = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
        const chart = data.chart;
        if (b.graph !== false && !image && !(Array.isArray(chart?.values) && chart.values.length > 1)) throw new Error("no chart");
        const questions = data.questions?.map(q => (chart ? { ...q, chart } : q));
        if (questions?.length) return Response.json({ questions, chart });
      } catch (e) { error = "AI का जवाब सही format में नहीं आया।"; status = 502; }
    }
    return fail(error, status);
  } catch (e) { return fail("Server error", 500); }
}
