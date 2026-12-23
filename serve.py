#!/usr/bin/env python3
"""Runs the app on this computer: python serve.py  (Python 3, nothing to install)

Sets JavaScript's file type itself, because Windows can report it as plain text,
which stops browsers from loading the app.
"""
import argparse
import functools
import http.server
import os
import webbrowser


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".html": "text/html",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


def main():
    ap = argparse.ArgumentParser(description="Run the music theory app locally")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-open", action="store_true", help="don't open a browser")
    args = ap.parse_args()
    root = os.path.dirname(os.path.abspath(__file__))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), functools.partial(Handler, directory=root))
    url = "http://localhost:%d/" % args.port
    print("Music theory app: %s  (Ctrl+C to stop)" % url, flush=True)
    if not args.no_open:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("Stopped.")


if __name__ == "__main__":
    main()
