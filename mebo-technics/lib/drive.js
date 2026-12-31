import { google } from "googleapis";

export const DEFAULT_FOLDER_ID = "1TEu99wMNd-nV8hqgMOLUbJtc-MXyygIV";
const CACHE_TTL_MS = 30 * 1000;

let cache = { folderId: "", updatedAt: 0, videos: [] };
let cachedDriveClient = null;
let cachedMode = null;

export function getFolderId() {
  return (process.env.GOOGLE_DRIVE_FOLDER_ID || DEFAULT_FOLDER_ID).trim();
}

function getServiceAccountCredentials() {
  const rawJson = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed.client_email && parsed.private_key) {
        return {
          client_email: parsed.client_email,
          private_key: String(parsed.private_key).replace(/\\n/g, "\n")
        };
      }
    } catch {
      throw setupError("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.");
    }
  }

  const email = (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "").trim();
  const key = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || "").trim();
  if (email && key) {
    return {
      client_email: email,
      private_key: key.replace(/\\n/g, "\n")
    };
  }

  return null;
}

export function isPrivateMode() {
  return Boolean(getServiceAccountCredentials());
}

function setupError(message) {
  const err = new Error(message);
  err.friendly = message;
  return err;
}

function formatDuration(millis) {
  const totalSec = Math.floor(Number(millis) / 1000);
  if (!totalSec || totalSec <= 0) return "";
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s.toString().padStart(2, "0")}s`;
  return `${s}s`;
}

export function getDriveClient() {
  const creds = getServiceAccountCredentials();
  const mode = creds ? "private" : "public";

  if (cachedDriveClient && cachedMode === mode) {
    return cachedDriveClient;
  }

  if (creds) {
    const auth = new google.auth.JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: ["https://www.googleapis.com/auth/drive.readonly"]
    });
    cachedDriveClient = google.drive({ version: "v3", auth });
    cachedMode = "private";
  } else {
    const apiKey = (process.env.GOOGLE_DRIVE_API_KEY || "").trim();
    if (!apiKey || apiKey.startsWith("YOUR_")) {
      throw setupError(
        "Missing Google Drive credentials in Vercel. Set GOOGLE_DRIVE_API_KEY (for a public folder) or GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY (for a private folder) in Vercel Environment Variables, then redeploy."
      );
    }
    cachedDriveClient = google.drive({ version: "v3", auth: apiKey });
    cachedMode = "public";
  }

  return cachedDriveClient;
}

export function explainError(err) {
  if (err.friendly) return err.friendly;

  const privateMode = isPrivateMode();
  const status = Number(err.response?.status || err.code) || 0;
  const text = `${err.message} ${JSON.stringify(err.response?.data?.error || err.errors || "")}`;

  if (/API key not valid|API_KEY_INVALID|API key expired|keyInvalid/i.test(text))
    return "Invalid API key. Check GOOGLE_DRIVE_API_KEY in Vercel Environment Variables (no quotes or spaces), then redeploy.";
  if (/referr?er/i.test(text))
    return "The API key has a website (referrer) restriction, which blocks Vercel Serverless Functions. In Google Cloud set Application restrictions to None and keep the API restriction on Google Drive API.";
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(text))
    return "Google Drive API is not enabled for this Google Cloud project. Enable it in Google Cloud, wait a few minutes, then press Refresh.";
  if (/API_KEY_SERVICE_BLOCKED|are blocked/i.test(text))
    return "The API key is not allowed to use Google Drive API. Add Google Drive API to the key's API restrictions.";
  if (/rateLimit|quota/i.test(text) || status === 429)
    return "Google Drive request limit reached. Wait a few minutes and press Refresh.";
  if (/invalid_grant/i.test(text))
    return "Google rejected the service account credentials. Check GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY in Vercel.";
  if (status === 404)
    return privateMode
      ? "Folder not found. Share it with the service account email (client_email) as Viewer."
      : "Folder not found or private. Set it to 'Anyone with the link: Viewer', or configure a service account in Vercel Environment Variables.";
  if (status === 401 || status === 403)
    return "Google denied permission. Check the folder's sharing settings and the API key/service account permissions.";
  return "Google Drive request failed. Check the Vercel Function logs for details.";
}

function escapeDriveQueryValue(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export async function fetchMp4VideosFromFolder(folderId = getFolderId()) {
  const drive = getDriveClient();
  const privateMode = isPrivateMode();

  const folder = await drive.files.get({
    fileId: folderId,
    fields: "id,mimeType,trashed",
    supportsAllDrives: true
  });
  if (folder.data.mimeType !== "application/vnd.google-apps.folder") {
    throw setupError("GOOGLE_DRIVE_FOLDER_ID points to a file, not a folder.");
  }
  if (folder.data.trashed) {
    throw setupError("This Google Drive folder is in the trash.");
  }

  const byFileId = new Map();
  let pageToken = undefined;

  do {
    const res = await drive.files.list({
      q: `'${escapeDriveQueryValue(folderId)}' in parents and mimeType = 'video/mp4' and trashed = false`,
      fields:
        "nextPageToken, files(id, name, description, createdTime, modifiedTime, videoMediaMetadata)",
      orderBy: "name",
      pageSize: 100,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });

    for (const file of res.data.files || []) {
      if (!file?.id || byFileId.has(file.id)) continue;
      const fileName = file.name || "Untitled Video.mp4";
      byFileId.set(file.id, {
        id: file.id,
        title: fileName.replace(/\.mp4$/i, ""),
        instructor: "MEBO TECHNICS",
        description: file.description || `MP4 instructional (${fileName})`,
        cover: privateMode
          ? ""
          : `https://drive.google.com/thumbnail?id=${encodeURIComponent(file.id)}&sz=w640`,
        duration: formatDuration(file.videoMediaMetadata?.durationMillis),
        driveFileId: file.id,
        createdTime: file.createdTime || file.modifiedTime || "",
        type: privateMode ? "private-stream" : "google-drive"
      });
    }

    pageToken = res.data.nextPageToken;
  } while (pageToken);

  return Array.from(byFileId.values()).sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { numeric: true })
  );
}

export async function getCatalogue({ forceRefresh = false } = {}) {
  const folderId = getFolderId();
  const isFresh =
    cache.folderId === folderId &&
    cache.updatedAt > 0 &&
    Date.now() - cache.updatedAt < CACHE_TTL_MS;

  if (!forceRefresh && isFresh) {
    return { ...cache, cached: true };
  }

  const videos = await fetchMp4VideosFromFolder(folderId);
  cache = { folderId, updatedAt: Date.now(), videos };
  return { ...cache, cached: false };
}
