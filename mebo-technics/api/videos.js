import { getCatalogue, explainError } from "../lib/drive.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Cache-Control", "no-store");

  try {
    const forceRefresh = req.query.refresh === "1";
    const catalogue = await getCatalogue({ forceRefresh });
    return res.status(200).json({ ...catalogue, count: catalogue.videos.length });
  } catch (err) {
    console.error("[Mebo Technics] Drive API error:", err.message);
    return res.status(502).json({ error: explainError(err) });
  }
}
