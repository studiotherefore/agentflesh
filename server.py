#!/usr/bin/env python3
"""Serve the AgentFlesh look editor on http://localhost:8140.

  GET  /                 the editor (editor/index.html)
  GET  /make-colors.js   the mod's own makeColors, so the editor checks colours the same way
  GET  /scene.js, /cards.js, /palette.js
                         the mod's own backdrop, cards and colours, so the preview draws the same
  GET  /api/state        {"looks": [...], "using": id, "session": {"mode": ...}}   (?session=<id>)
  POST /api/look         {"look": {...}}       save a look to the data folder's looks/
  POST /api/delete       {"id": ...}           move your look to looks/.trash/ (not the one in use);
                                               for an edited built-in look, back to the original
  POST /api/use          {"id": ...}           the look every session uses (using.json)
  POST /api/session      {"id": session id, "mode": "inherit"|"off"}   one session's own choice

The looks that ship with AgentFlesh (looks/ beside this file) are read-only. Your looks
and choices live in the data folder, ~/.claude/agentflesh (or $AGENTFLESH_DATA), so an
update never touches them; a look there with a built-in's id is your edited copy of it.
Only ever writes inside the data folder. Listens on localhost only, and refuses posts
from any other page.
"""
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
BUILT_IN = os.path.join(HERE, "looks")
DATA = os.environ.get("AGENTFLESH_DATA") or os.path.join(os.path.expanduser("~"), ".claude", "agentflesh")
LOOKS = os.path.join(DATA, "looks")
TRASH = os.path.join(LOOKS, ".trash")
USING = os.path.join(DATA, "using.json")
SESSIONS = os.path.join(DATA, "sessions.json")
EDITOR = os.path.join(HERE, "editor", "index.html")
MAKE_COLORS = os.path.join(HERE, "hooks", "make-colors.js")
SHARED = {f"/{n}": os.path.join(HERE, "hooks", n) for n in ("scene.js", "cards.js", "palette.js")}
DEFAULT_LOOK = "lightbox"
# Looks renamed since a choice was saved: an old id still finds its look.
RENAMED = {"lighttable": "lightbox"}
SESSION_DAYS = 14
PORT = 8140
LOCK = threading.Lock()
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}$")


def load_json(path, fallback):
    try:
        with open(path) as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return fallback


def write_json(path, data):
    # Write beside, then swap in, so the mod never reads half a file.
    tmp = path + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    os.replace(tmp, path)


def read_looks(folder):
    out = {}
    if os.path.isdir(folder):
        for name in sorted(os.listdir(folder)):
            if name.endswith(".json"):
                look = load_json(os.path.join(folder, name), None)
                if isinstance(look, dict) and look.get("id") == name[:-5]:
                    out[look["id"]] = look
    return out


def looks():
    """Every look: built-in ones (marked builtIn, edited when yours overrides it), then yours."""
    built, mine = read_looks(BUILT_IN), read_looks(LOOKS)
    out = []
    for lid, look in built.items():
        out.append({**mine.get(lid, look), "builtIn": True, "edited": lid in mine})
    out += [{**look, "builtIn": False} for lid, look in mine.items() if lid not in built]
    return out


def using():
    data = load_json(USING, {})
    lid = data.get("look") if isinstance(data, dict) and data.get("look") else DEFAULT_LOOK
    return RENAMED.get(lid, lid)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code, body, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def file(self, path, kind):
        with open(path, "rb") as fh:
            return self.reply(200, fh.read(), kind)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path in ("/", "/index.html"):
            return self.file(EDITOR, "text/html; charset=utf-8")
        if url.path == "/make-colors.js":
            return self.file(MAKE_COLORS, "text/javascript; charset=utf-8")
        if url.path in SHARED:
            return self.file(SHARED[url.path], "text/javascript; charset=utf-8")
        if url.path == "/api/state":
            sid = parse_qs(url.query).get("session", [""])[0]
            mine = load_json(SESSIONS, {}).get(sid, {}) if sid else {}
            return self.reply(200, {"looks": looks(), "using": using(),
                                    "session": {"mode": mine.get("mode", "inherit")} if sid else None})
        return self.reply(404, {"error": "not found"})

    def do_POST(self):
        origin = self.headers.get("Origin")
        if origin and origin not in (f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"):
            return self.reply(403, {"error": "forbidden"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        except ValueError:
            return self.reply(400, {"error": "bad json"})
        path = urlsplit(self.path).path
        with LOCK:
            if path == "/api/look":
                look = body.get("look")
                lid = isinstance(look, dict) and look.get("id")
                if not lid or not ID.match(lid) or not isinstance(look.get("colors"), dict):
                    return self.reply(400, {"error": "a look needs a lowercase id and colors"})
                look = {k: v for k, v in look.items() if k not in ("builtIn", "edited")}
                os.makedirs(LOOKS, exist_ok=True)
                write_json(os.path.join(LOOKS, lid + ".json"), look)
                return self.reply(200, {"ok": True, "id": lid})
            if path == "/api/delete":
                lid = body.get("id", "")
                full = os.path.join(LOOKS, f"{lid}.json")
                if not ID.match(lid) or not os.path.isfile(full):
                    return self.reply(404, {"error": "only your own looks and edits can be removed"})
                is_built_in = os.path.isfile(os.path.join(BUILT_IN, f"{lid}.json"))
                if lid == using() and not is_built_in:
                    return self.reply(400, {"error": "that look is in use; use another first"})
                os.makedirs(TRASH, exist_ok=True)
                os.replace(full, os.path.join(TRASH, f"{lid}-{int(time.time())}.json"))
                return self.reply(200, {"ok": True})
            if path == "/api/use":
                lid = body.get("id", "")
                if not ID.match(lid) or not any(os.path.isfile(os.path.join(d, f"{lid}.json")) for d in (LOOKS, BUILT_IN)):
                    return self.reply(404, {"error": "no such look"})
                os.makedirs(DATA, exist_ok=True)
                write_json(USING, {"look": lid})
                return self.reply(200, {"ok": True})
            if path == "/api/session":
                sid, mode = body.get("id"), body.get("mode")
                if not isinstance(sid, str) or not sid or len(sid) > 100 or mode not in ("inherit", "off"):
                    return self.reply(400, {"error": "a session id, and inherit or off"})
                now = time.time() * 1000
                sessions = {k: v for k, v in load_json(SESSIONS, {}).items()
                            if now - v.get("at", 0) < SESSION_DAYS * 86400000}
                if mode == "inherit":
                    sessions.pop(sid, None)
                else:
                    sessions[sid] = {"mode": mode, "at": now}
                os.makedirs(DATA, exist_ok=True)
                write_json(SESSIONS, sessions)
                return self.reply(200, {"ok": True})
        return self.reply(404, {"error": "not found"})


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
