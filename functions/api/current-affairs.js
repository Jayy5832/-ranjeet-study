// GitHub path: functions/api/current-affairs.js  (PIB की official RSS, बिना AI key)
export async function onRequestGet({ request, waitUntil }) {
  const key = new Request(new URL("/api/current-affairs?src=pib", request.url));
  const hit = await caches.default.match(key);
  if (hit) return hit;

  const decode = s => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();

  for (const lang of [2, 1]) {
    try {
      const r = await fetch(`https://pib.gov.in/RssMain.aspx?ModId=6&Lang=${lang}&Regid=3`,
        { headers: { "User-Agent": "Mozilla/5.0 RanjeetStudy" } });
      if (!r.ok) continue;
      const xml = await r.text();
      const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
        const get = tag => decode(m[1].match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] || "");
        return { title: get("title"), uri: get("link") };
      }).filter(x => x.title && /^https?:\/\//.test(x.uri)).slice(0, 25);
      if (!items.length) continue;
      const res = Response.json({ items }, { headers: { "Cache-Control": "public, max-age=1800" } });
      waitUntil(caches.default.put(key, res.clone()));
      return res;
    } catch (e) {}
  }
  return Response.json({ error: "PIB से खबर नहीं मिल सकी। थोड़ी देर बाद देखें।" }, { status: 502 });
}
