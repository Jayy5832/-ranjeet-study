// GitHub path: functions/api/groq.js   (Cloudflare secret: GROQ_API_KEY)
const TEXT = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"], VIEW = ["qwen/qwen3.8-27b", "qwen/qwen3.6-27b"];
export async function onRequestPost({ request, env }) {
  const fail = (error, status) => Response.json({ error }, { status });
  if (!env.GROQ_API_KEY) return fail("GROQ_API_KEY set नहीं है।", 500);
  let b; try { b = await request.json(); } catch { return fail("गलत request", 400); }
  const cut = (v, n) => String(v || "").trim().slice(0, n);
  const image = typeof b.image === "string" && b.image.startsWith("data:image/") && b.image.length < 4000000 ? b.image : "";
  async function ai(prompt, json, effort = "low", models = image ? VIEW : TEXT) {
    const content = image ? [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: image } }] : prompt;
    let error = "Groq से जवाब नहीं मिला।", status = 502;
    for (const model of models) {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.GROQ_API_KEY },
        body: JSON.stringify({ model, messages: [{ role: "user", content }], max_completion_tokens: 5000, ...(model.includes("gpt-oss") ? { reasoning_effort: effort } : {}) })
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
  const tool = ["di", "gk", "english", "file", "math"].includes(b.tool) ? b.tool : b.graph ? "di" : "gk";
  const topic = cut(b.topic, 200), text = cut(b.text, 7000);
  const num = Math.min(Math.max(+b.num || 5, 1), 5);
  const level = ["Easy", "Moderate", "Tough", "Mix"].includes(b.level) ? b.level : "Mix";
  const types = ["bar", "hbar", "grouped", "stacked", "line", "multiline", "pie", "doughnut", "table"];
  const type = types.includes(b.chart) ? b.chart : types[Math.random() * types.length | 0];
  const multi = ["grouped", "stacked", "multiline", "table"].includes(type);
  const sub = cut(b.sub, 200);
  const kind = {
    math: `Maths, exam: ${cut(b.exam, 20) || "SSC"}, topic: ${cut(b.topic, 100) || "mixed arithmetic और advance maths"}।`,
    di: `सिर्फ़ Data Interpretation${topic ? " (" + topic + ")" : ""}। सबसे ऊपर "chart":{"type":"${type}","title":"... (काल्पनिक)","labels":[4-6 नाम],"series":[{"name":"","values":[धनात्मक संख्याएँ, labels के बराबर]}]} दो, series ${multi ? "2 या 3" : "ठीक 1"}। सभी सवाल इसी data पर हों (प्रतिशत, अनुपात, औसत, अंतर, वृद्धि)। सवाल के अंदर table या data दोबारा मत लिखो।`,
    gk: `GK/GS ${b.exam === "UPPSC" ? "UPPSC PCS स्तर" : "सभी competitive exams स्तर"}, विषय: ${topic || "इतिहास, भूगोल, राजव्यवस्था, अर्थव्यवस्था, विज्ञान, UP विशेष"}। कथन-कारण और मिलान वाले भी हों। ताज़ा खबरें मत पूछो।`,
    english: b.style === "passage" ? 'English reading comprehension: सबसे ऊपर "passage" (120-180 English words) दो, सभी सवाल उसी पर, सवाल और options English में।'
      : b.style === "error" ? "English error spotting: सवाल और options English में, हर वाक्य के हिस्से (A)(B)(C)(D) हों।" : "English grammar और vocabulary (error spotting, synonym, antonym, fill in the blank)। सवाल और options English में।",
    file: `नीचे दी ${image ? "photo" : "सामग्री"} पर ही आधारित सवाल बनाओ।\n${text}`
  }[tool];
  const hard = {
    Easy: "Easy: एक concept, 1-2 step।",
    Moderate: "Moderate: SSC CGL Tier-1 स्तर, कम से कम 3 step, सीधा formula लगाने से हल न हो।",
    Tough: "Tough: SSC CGL Tier-2 / Mains स्तर। हर सवाल में 2 या अधिक concept मिले हों, कम से कम 4-5 step, शर्तें अप्रत्यक्ष हों, options पास-पास हों और आम गलती वाले जाल हों। एक-line formula वाला सवाल बिल्कुल नहीं।",
    Mix: "Moderate और Tough (SSC CGL Tier-1 व Tier-2) का mix।" }[level];
  const solve = tool === "math" || tool === "di"
    ? 'e में SSC pattern का हल नई-नई lines (\\n) में दो: "दिया है:", "Concept:", "Step 1:", "Step 2:" ..., "Short trick:" (हो तो), "उत्तर:"।'
    : 'e में हिंदी में बताओ कि सही option क्यों सही है और बाकी क्यों गलत।';
  if (tool === "file" && !image && !text) return fail("Photo या PDF डालें।", 400);
  const r = await ai(`${kind}\n${num} MCQ बनाओ, ${hard} ${sub ? "सारे सवाल सिर्फ़ इस topic/sub-topic पर हों: " + sub + "। " : ""}हर सवाल का एक ही सही उत्तर हो और गणना दोबारा जाँचो। ${solve} markdown table मत बनाओ। seed ${Math.random().toString(36).slice(2, 7)}। सिर्फ़ JSON दो: {"questions":[{"q":"","o":["","","",""],"a":0,"s":"sub-topic","e":""}]}`, true, tool === "math" || tool === "di" ? "medium" : "low");
  if (!r.out) return fail(r.error, r.status);
  let chart = r.out.chart;
  const nm = v => Number(String(v).replace(/[^0-9.\-]/g, ""));
  if (chart && !chart.series && chart.values) chart.series = [{ name: "", values: chart.values }];
  if (chart?.series) chart.series = chart.series.map(s => ({ ...s, values: (s.values || []).map(nm) }));
  if (tool === "di") {
    const ok = chart?.labels?.length > 1 && chart.series?.length && chart.series.every(s => s.values?.length === chart.labels.length && s.values.every(v => +v >= 0));
    if (!ok) return fail("graph सही नहीं बना, दोबारा कोशिश करें।", 502);
    chart = { ...chart, type, values: chart.series[0].values };
  } else chart = undefined;
  const questions = (r.out.questions || []).filter(q => q?.q && q.o?.length === 4 && q.o[q.a] !== undefined)
    .map(q => ({ ...q, chart, passage: r.out.passage }));
  // Maths और DI: दूसरा model बिना उत्तर देखे खुद हल करता है; मेल न खाए तो सवाल हटता है
  if ((tool === "math" || tool === "di") && questions.length) {
    const v = await ai(`इन MCQ को ध्यान से खुद हल करो। किसी का कोई option सही न हो या एक से ज़्यादा सही हों तो -1 दो। सिर्फ़ JSON दो: {"a":[हर सवाल के सही option का index 0-3]}\n${chart ? "Data: " + JSON.stringify(chart) + "\n" : ""}${JSON.stringify(questions.map(q => ({ q: q.q, o: q.o })))}`, true, "medium", [...TEXT].reverse());
    if (Array.isArray(v.out?.a)) {
      const ok = questions.filter((q, i) => Number(v.out.a[i]) === Number(q.a));
      return ok.length ? Response.json({ questions: ok, chart }) : fail("सवाल जाँच में पास नहीं हुए, दोबारा बन रहे हैं।", 502);
    }
    questions.forEach(q => (q.e = "⚠️ इस उत्तर की दोबारा जाँच नहीं हो सकी।\n" + (q.e || "")));
  }
  return questions.length ? Response.json({ questions, chart }) : fail("सवाल नहीं बने, दोबारा कोशिश करें।", 502);
}
