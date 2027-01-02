// GitHub path: functions/api/youtube.js   (Cloudflare secret: YOUTUBE_API_KEY)
const BLOCK = /movie|film|comedy|funny|prank|song|gaana|gana\b|dance|reels?|shorts?|trailer|web ?series|serial|bhojpuri|roast|meme|vlog|gaming|gameplay|फिल्म|मूवी|कॉमेडी|गाना|गाने|डांस/i;
export async function onRequestGet({ request, env, waitUntil }) {
  const fail = (error, status) => Response.json({ error }, { status });
  if (!env.YOUTUBE_API_KEY) return fail("YOUTUBE_API_KEY set नहीं है।", 500);
  const u = new URL(request.url);
  const q = (u.searchParams.get("q") || "").trim().slice(0, 100);
  const page = (u.searchParams.get("page") || "").slice(0, 100);
  if (!q) return fail("कुछ search करें।", 400);
  if (BLOCK.test(q)) return fail("यहाँ सिर्फ़ पढ़ाई वाली चीज़ें search होती हैं।", 400);
  const key = new Request(`${u.origin}/api/youtube?q=${encodeURIComponent(q.toLowerCase())}&page=${page}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const api = async (path, params) => {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY })}`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.errors?.[0]?.reason === "quotaExceeded" ? "आज की search limit खत्म हो गयी।" : d.error?.message);
    return d;
  };
  try {
    // 27 = Education category
    const s = await api("search", { part: "snippet", q, type: "video", videoCategoryId: "27", safeSearch: "strict", videoEmbeddable: "true", regionCode: "IN", relevanceLanguage: "hi", maxResults: "25", ...(page ? { pageToken: page } : {}) });
    const ids = (s.items || []).map(i => i.id.videoId).join(",");
    const v = ids ? await api("videos", { part: "snippet,contentDetails,statistics", id: ids }) : { items: [] };
    const items = v.items.map(x => {
      const [, h = 0, m = 0, sec = 0] = x.contentDetails.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || [];
      return { id: x.id, title: x.snippet.title, channel: x.snippet.channelTitle, thumb: x.snippet.thumbnails.medium?.url, date: x.snippet.publishedAt.slice(0, 10), views: +x.statistics?.viewCount || 0, seconds: h * 3600 + m * 60 + +sec, cat: x.snippet.categoryId };
    }).filter(x => x.cat === "27" && x.seconds >= 180 && !BLOCK.test(x.title)); // Shorts/reels बाहर
    const res = Response.json({ items, next: s.nextPageToken || "" }, { headers: { "Cache-Control": "public, max-age=21600" } });
    waitUntil(caches.default.put(key, res.clone()));
    return res;
  } catch (e) { return fail(e.message || "YouTube से जवाब नहीं मिला।", 502); }
}
