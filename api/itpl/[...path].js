const ITPL_BASE_URL = "https://app.itplconnect.com/api/v1";

export default async function handler(req, res) {
  const apiKey = process.env.ITPL_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      success: false,
      message: "ITPL_API_KEY environment variable is not configured on the server.",
    });
  }

  const rawPath = req.query?.path;
  const segments = Array.isArray(rawPath) ? rawPath : rawPath ? [rawPath] : [];
  if (segments.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Missing ITPL API endpoint path.",
    });
  }

  const cleanSegments = segments.map((s) => encodeURIComponent(String(s))).join("/");
  const queryParams = new URLSearchParams();
  Object.entries(req.query || {}).forEach(([key, val]) => {
    if (key === "path" || val === undefined || val === null || val === "") return;
    if (Array.isArray(val)) {
      val.forEach((v) => queryParams.append(key, String(v)));
    } else {
      queryParams.append(key, String(val));
    }
  });

  const qs = queryParams.toString();
  const targetUrl = `${ITPL_BASE_URL}/${cleanSegments}${qs ? `?${qs}` : ""}`;

  const method = (req.method || "GET").toUpperCase();
  const headers = {
    "X-API-Key": apiKey,
    Accept: "application/json",
  };

  const fetchOptions = { method, headers };

  if (method !== "GET" && method !== "HEAD" && req.body !== undefined) {
    headers["Content-Type"] = "application/json";
    fetchOptions.body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  }

  try {
    const upstream = await fetch(targetUrl, fetchOptions);
    const text = await upstream.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { success: upstream.ok, message: text || upstream.statusText };
    }
    return res.status(upstream.status).json(parsed);
  } catch (err) {
    console.error("ITPL proxy error:", err);
    return res.status(502).json({
      success: false,
      message: err?.message || "Failed to reach ITPL Connect API.",
    });
  }
}
