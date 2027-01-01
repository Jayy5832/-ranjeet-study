// GitHub path: functions/api/groq.js   (Cloudflare secret: GROQ_API_KEY)
const TEXT = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"], VIEW = ["qwen/qwen3.8-27b", "qwen/qwen3.6-27b"];
export async function onRequestPost({ request, env }) {
  const fail = (error, status) => Response.json({ error }, { status });
  if (!env.GROQ_API_KEY) return fail("GROQ_API_KEY set नहीं है।", 500);
  let b; try { b = await request.json(); } catch { return fail("गलत request", 400); }
  const cut = (v, n) => String(v || "").trim().slice(0, n);
  const image = typeof b.image === "string" && b.image.startsWith("data:image/") && b.image.length < 4000000 ? b.image : "";
  async function ai(prompt, json) {
    const content = image ? [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: image } }] : prompt;
    let error = "Groq से जवाब नहीं मिला।", status = 502;
    for (const model of image ? VIEW : TEXT) {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.GROQ_API_KEY },
        body: JSON.stringify({ model, messages: [{ role: "user", content }], max_completion_tokens: 5000, ...(model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}) })
      });
      const d = await r.json().catch(() => ({}));
      const t = (d.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (!r.ok) { error = d.error?.message || error; status = r.status; continue; }
      try { if (t) return { out: json ? JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)) : t }; }
      catch { error = "AI का जवाब सही format में नहीं आया।"; status = 502; }
    }
    return { error, status };
  }
  const lang = cut(b.lang, 20) || "हिंदी";
  if (b.mode === "ask") {
    const ask = cut(b.ask, 4000);
    if (!ask && !image) return fail("सवाल लिखें।", 400);
    const r = await ai(b.translate ? `नीचे के text का ${lang} में अनुवाद करो। सिर्फ़ अनुवाद दो:\n${ask}`
      : `पढ़ाई में मदद करने वाले teacher की तरह ${lang} में सही, step-by-step जवाब दो। पक्का न हो तो साफ़ बताओ। markdown table मत बनाओ।\n${ask || "photo का सवाल हल करो।"}`);
    return r.out ? Response.json({ answer: r.out }) : fail(r.error, r.status);
  }
  const tool = ["di", "gk", "english", "file"].includes(b.tool) ? b.tool : b.graph ? "di" : "gk";
  const topic = cut(b.topic, 200), text = cut(b.text, 7000);
  const num = Math.min(Math.max(+b.num || 5, 1), 5);
  const level = ["Easy", "Moderate", "Tough", "Mix"].includes(b.level) ? b.level : "Mix";
  const types = ["bar", "hbar", "grouped", "stacked", "line", "multiline", "pie", "doughnut", "table"];
  const type = types.includes(b.chart) ? b.chart : types[Math.random() * types.length | 0];
  const multi = ["grouped", "stacked", "multiline", "table"].includes(type);
  const kind = {
    di: `सिर्फ़ Data Interpretation${topic ? " (" + topic + ")" : ""}। सबसे ऊपर "chart":{"type":"${type}","title":"... (काल्पनिक)","labels":[4-6 नाम],"series":[{"name":"","values":[धनात्मक संख्याएँ, labels के बराबर]}]} दो, series ${multi ? "2 या 3" : "ठीक 1"}। सभी सवाल इसी data पर हों (प्रतिशत, अनुपात, औसत, अंतर, वृद्धि)। सवाल के अंदर table या data दोबारा मत लिखो।`,
    gk: `GK/GS ${b.exam === "UPPSC" ? "UPPSC PCS स्तर" : "सभी competitive exams स्तर"}, विषय: ${topic || "इतिहास, भूगोल, राजव्यवस्था, अर्थव्यवस्था, विज्ञान, UP विशेष"}। कथन-कारण और मिलान वाले भी हों। ताज़ा खबरें मत पूछो।`,
    english: b.style === "passage" ? 'English reading comprehension: सबसे ऊपर "passage" (120-180 English words) दो, सभी सवाल उसी पर, सवाल और options English में।'
      : b.style === "error" ? "English error spotting: सवाल और options English में, हर वाक्य के हिस्से (A)(B)(C)(D) हों।" : "English grammar और vocabulary (error spotting, synonym, antonym, fill in the blank)। सवाल और options English में।",
    file: `नीचे दी ${image ? "photo" : "सामग्री"} पर ही आधारित सवाल बनाओ।\n${text}`
  }[tool];
  if (tool === "file" && !image && !text) return fail("Photo या PDF डालें।", 400);
  const r = await ai(`${kind}\n${num} MCQ बनाओ, कठिनाई: ${level}। हर सवाल का एक ही सही उत्तर हो और गणना दोबारा जाँचो। व्याख्या (e) हिंदी में। markdown table मत बनाओ। seed ${Math.random().toString(36).slice(2, 7)}। सिर्फ़ JSON दो: {"questions":[{"q":"","o":["","","",""],"a":0,"s":"sub-topic","e":""}]}`, true);
  if (!r.out) return fail(r.error, r.status);
  let chart = r.out.chart;
  if (tool === "di") {
    const ok = chart?.labels?.length > 1 && chart.series?.length && chart.series.every(s => s.values?.length === chart.labels.length && s.values.every(v => +v >= 0));
    if (!ok) return fail("graph सही नहीं बना, दोबारा कोशिश करें।", 502);
    chart = { ...chart, type, values: chart.series[0].values };
  } else chart = undefined;
  const questions = (r.out.questions || []).filter(q => q?.q && q.o?.length === 4 && q.o[q.a] !== undefined)
    .map(q => ({ ...q, chart, passage: r.out.passage }));
  return questions.length ? Response.json({ questions, chart }) : fail("सवाल नहीं बने, दोबारा कोशिश करें।", 502);
}
