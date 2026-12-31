import { pipeline } from "stream";
import { getCatalogue, getDriveClient, isPrivateMode } from "../../lib/drive.js";

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).end("Method not allowed");
  }

  if (!isPrivateMode()) {
    return res.status(404).json({
      error: "Streaming proxy is only enabled when using a Google Service Account."
    });
  }

  const fileId = typeof req.query.id === "string" ? req.query.id : "";
  if (!/^[a-zA-Z0-9_-]+$/.test(fileId)) {
    return res.status(400).json({ error: "Invalid file ID" });
  }

  try {
    const { videos } = await getCatalogue();
    if (!videos.some((v) => v.id === fileId)) {
      return res.status(404).json({ error: "Video not found in configured folder" });
    }

    const upstream = await getDriveClient().files.get(
      { fileId, alt: "media", supportsAllDrives: true },
      {
        responseType: "stream",
        headers: req.headers.range ? { Range: req.headers.range } : {}
      }
    );

    res.status(upstream.status);
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Accept-Ranges", "bytes");
    for (const name of ["content-length", "content-range"]) {
      if (upstream.headers[name]) {
        res.setHeader(name, upstream.headers[name]);
      }
    }

    if (req.method === "HEAD") {
      return res.end();
    }

    pipeline(upstream.data, res, (err) => {
      if (err) console.error("[Mebo Technics] Stream pipeline error:", err.message);
    });
  } catch (err) {
    console.error("[Mebo Technics] Stream error:", err.message);
    if (!res.headersSent) {
      return res.status(502).json({ error: "Failed to stream video from Google Drive." });
    }
    res.end();
  }
}
