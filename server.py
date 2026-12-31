import json
import os
import re
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# Change HTML_DIR only if your index.html is in a different folder
HTML_DIR = Path(r"C:\Users\User\OneDrive\Desktop\mebo thechnic")
VIDEOS_DIR = Path(r"C:\Users\User\OneDrive\Desktop\mebo thechnic\videos")

VIDEO_EXTS = {".mp4", ".webm", ".mov", ".m4v", ".mkv"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "item"


def clean_title(filename: str) -> str:
    stem = Path(filename).stem
    return re.sub(r"[-_]+", " ", stem).strip()


def scan_videos() -> list[dict]:
    if not VIDEOS_DIR.exists():
        return []

    instructionals = []

    root_videos = sorted(
        [p for p in VIDEOS_DIR.iterdir() if p.is_file() and p.suffix.lower() in VIDEO_EXTS],
        key=lambda p: p.name.lower(),
    )
    if root_videos:
        instructionals.append({
            "id": "general-videos",
            "title": "General Instructionals",
            "instructor": "MEBO TECHNICS",
            "description": f"{len(root_videos)} lesson(s) from the videos root folder.",
            "cover": "",
            "duration": f"{len(root_videos)} lessons",
            "chapters": [{
                "title": "Lessons",
                "lessons": [
                    {
                        "id": slugify(p.stem),
                        "title": clean_title(p.name),
                        "duration": "Local",
                        "url": "/media/" + urllib.parse.quote(p.name),
                    }
                    for p in root_videos
                ],
            }],
        })

    folders = sorted(
        [p for p in VIDEOS_DIR.iterdir() if p.is_dir()],
        key=lambda p: p.name.lower(),
    )

    for folder in folders:
        files = sorted(
            [p for p in folder.iterdir() if p.is_file()],
            key=lambda p: p.name.lower(),
        )
        videos = [p for p in files if p.suffix.lower() in VIDEO_EXTS]
        if not videos:
            continue

        cover_file = next((p for p in files if p.suffix.lower() in IMAGE_EXTS), None)
        rel_folder = folder.relative_to(VIDEOS_DIR).as_posix()
        cover_url = "/media/" + urllib.parse.quote(f"{rel_folder}/{cover_file.name}") if cover_file else ""

        lessons = []
        for idx, vid in enumerate(videos, start=1):
            rel_vid = vid.relative_to(VIDEOS_DIR).as_posix()
            lessons.append({
                "id": f"{slugify(folder.name)}-{idx}",
                "title": clean_title(vid.name),
                "duration": "Local",
                "url": "/media/" + urllib.parse.quote(rel_vid),
            })

        instructionals.append({
            "id": slugify(rel_folder),
            "title": folder.name,
            "instructor": "MEBO TECHNICS",
            "description": f"{len(lessons)} lesson(s) auto-loaded from local folder.",
            "cover": cover_url,
            "duration": f"{len(lessons)} lessons",
            "chapters": [{
                "title": "Lessons",
                "lessons": lessons,
            }],
        })

    return instructionals


class MeboHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HTML_DIR), **kwargs)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path == "/api/instructionals":
            payload = json.dumps(scan_videos()).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return

        if parsed.path.startswith("/media/"):
            rel_path = urllib.parse.unquote(parsed.path[len("/media/"):])
            target = (VIDEOS_DIR / rel_path).resolve()
            if not str(target).startswith(str(VIDEOS_DIR.resolve())) or not target.is_file():
                self.send_error(404, "Media file not found")
                return
            self.serve_range_file(target)
            return

        super().do_GET()

    def serve_range_file(self, file_path: Path):
        size = file_path.stat().st_size
        ext = file_path.suffix.lower()
        mime_map = {
            ".mp4": "video/mp4",
            ".webm": "video/webm",
            ".mov": "video/quicktime",
            ".m4v": "video/mp4",
            ".mkv": "video/x-matroska",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
            ".webp": "image/webp",
        }
        content_type = mime_map.get(ext, "application/octet-stream")
        range_header = self.headers.get("Range")

        start, end = 0, size - 1
        status = 200

        if range_header:
            match = re.match(r"bytes=(\d*)-(\d*)", range_header)
            if match:
                s, e = match.groups()
                start = int(s) if s else 0
                end = int(e) if e else size - 1
                if start > end or end >= size:
                    self.send_error(416, "Requested Range Not Satisfiable")
                    return
                status = 206

        length = end - start + 1
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()

        with open(file_path, "rb") as f:
            f.seek(start)
            remaining = length
            chunk_size = 1024 * 256
            while remaining > 0:
                chunk = f.read(min(chunk_size, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)


if __name__ == "__main__":
    VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", 8080), MeboHandler)
    print(f"MEBO TECHNICS -> http://127.0.0.1:8080")
    print(f"HTML folder   -> {HTML_DIR}")
    print(f"Videos folder -> {VIDEOS_DIR}")
    server.serve_forever()
