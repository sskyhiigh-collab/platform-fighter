"""Local beta-test server for the game.

Serves this folder at http://127.0.0.1:8765 and opens the game in the browser. Controllers (Gamepad API, and the
WebUSB GameCube adapter) work here, unlike in the shared Artifact. Run:  py serve.py   (Ctrl+C stops it)
"""
import http.server, os, sys, threading, webbrowser

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
OPEN = '--no-open' not in sys.argv                    # --no-open: don't open a browser tab (for tools that open their own)
PORT = int(ARGS[0]) if ARGS else 8765
ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can map .js to text/plain in the registry, which stops ES modules from loading: set the types here
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
                      '.glb': 'model/gltf-binary', '.wav': 'audio/wav', '.json': 'application/json'}

    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')   # a plain reload always picks up edited files
        super().end_headers()

    def log_message(self, fmt, *args):
        if args and str(args[1])[0] in '45':          # only report missing files and errors
            super().log_message(fmt, *args)


if __name__ == '__main__':
    url = f'http://127.0.0.1:{PORT}/index.html'
    try:
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    except OSError:
        print(f'Port {PORT} is already in use (a server may already be running). Opening {url}')
        webbrowser.open(url)
        sys.exit(0)
    print(f'Serving the game at {url}  (Ctrl+C to stop)')
    if OPEN: threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')
