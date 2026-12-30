export async function onRequestPost({ request, env }) {
  try {
    if (!env.GEMINI_API_KEY) {
      return Response.json(
        { error: "Gemini API key is not configured." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const prompt = String(body.prompt || body.message || "").trim();
    const image = typeof body.image === "string" ? body.image : "";

    if (image.length > 8000000) {
      return Response.json({ error: "Photo बहुत बड़ी है।" }, { status: 413 });
    }

    const parts = [{ text: prompt }];
    if (image) {
      const mimeType = image.startsWith("iVBOR") ? "image/png"
        : image.startsWith("UklGR") ? "image/webp" : "image/jpeg";
      parts.push({ inlineData: { mimeType, data: image } });
    }

    if (!prompt || prompt.length > 12000) {
      return Response.json(
        { error: "Please enter a question (maximum 12000 characters)." },
        { status: 400 }
      );
    }

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts
            }
          ]
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return Response.json(
        { error: data.error?.message || "Gemini API request failed." },
        { status: response.status }
      );
    }

    const answer =
      data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("") || "No answer received.";

    return Response.json({ answer });

  } catch (error) {
    return Response.json(
      { error: "Server error. Please try again." },
      { status: 500 }
    );
  }
}
