"""Local server for the game, and a relay for online matches.

Serves the game at http://127.0.0.1:8765 and opens it in the browser. Controllers (Gamepad API, and the WebUSB
GameCube adapter) work here, unlike in the shared Artifact.

It also relays online matches over a WebSocket (/relay), for networks that block the game's peer-to-peer
connections (public / apartment Wi-Fi, some mobile data). A page loaded from this server plays online through it
automatically. To host friends from your PC:
    py serve.py 8765 --public
then forward that TCP port on your router to this PC, and have them open  http://<your public IP>:8765
(you play at http://127.0.0.1:8765). Only the game's own files are served.

    py serve.py [port] [--public] [--no-open]      (Ctrl+C stops it)
"""
import base64, hashlib, http.server, json, os, random, socket, string, struct, sys, threading, webbrowser

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
OPEN = '--no-open' not in sys.argv                    # --no-open: don't open a browser tab (for tools that open their own)
PUBLIC = '--public' in sys.argv                       # --public: listen on every network interface, not just this PC
PORT = int(ARGS[0]) if ARGS else 8765
ROOT = os.path.dirname(os.path.abspath(__file__))
# What the server will hand out: the game and its assets (never .git, the work folder, settings or docs)
ALLOWED = ('/index.html', '/css/', '/src/', '/models/', '/sounds/', '/favicon.ico', '/tools/', '/previews/', '/textures/')


# ---------- WebSocket relay: rooms by peer id, messages passed between peers ----------
CLIENTS, LOCK = {}, threading.Lock()


class Client:
    def __init__(self, handler):
        self.h, self.id, self.peers, self.wlock = handler, None, set(), threading.Lock()

    def send(self, obj):
        data = json.dumps(obj, separators=(',', ':')).encode()
        n = len(data)
        head = bytes([0x81]) + (bytes([n]) if n < 126 else bytes([126]) + struct.pack('>H', n) if n < 65536 else bytes([127]) + struct.pack('>Q', n))
        try:
            with self.wlock:
                self.h.wfile.write(head + data); self.h.wfile.flush()
        except OSError:
            pass


def read_frame(rf):
    """One message from the browser (frames are masked); returns (opcode, payload), or None when the socket closes."""
    buf, op0 = b'', None
    while True:
        h = rf.read(2)
        if len(h) < 2: return None
        fin, op, ln = h[0] & 0x80, h[0] & 0x0F, h[1] & 0x7F
        if ln == 126: ln = struct.unpack('>H', rf.read(2))[0]
        elif ln == 127: ln = struct.unpack('>Q', rf.read(8))[0]
        mask = rf.read(4) if h[1] & 0x80 else b'\0\0\0\0'
        data = rf.read(ln)
        if ln and mask != b'\0\0\0\0':                # unmask in one go (a per-byte Python loop held the relay thread up)
            data = (int.from_bytes(data, 'big') ^ int.from_bytes((mask * (ln // 4 + 1))[:ln], 'big')).to_bytes(ln, 'big')
        if op >= 8: return op, bytes(data)            # control frames are never fragmented
        if op0 is None: op0 = op
        buf += data
        if fin: return op0, buf


def relay(handler):
    me = Client(handler)
    try:
        while True:
            fr = read_frame(handler.rfile)
            if fr is None or fr[0] == 8: break
            if fr[0] == 9:                                # ping: pong
                with me.wlock: handler.wfile.write(bytes([0x8A, len(fr[1])]) + fr[1]); handler.wfile.flush()
                continue
            if fr[0] not in (1, 2): continue
            m = json.loads(fr[1])
            t = m.get('t')
            if t == 'hello':
                with LOCK:
                    want = m.get('id')
                    if want and want in CLIENTS: me.send({'t': 'error', 'type': 'unavailable-id'}); continue
                    me.id = want or 'r-' + ''.join(random.choice(string.ascii_lowercase + string.digits) for _ in range(10))
                    CLIENTS[me.id] = me
                me.send({'t': 'welcome', 'id': me.id})
            elif me.id is None:
                continue
            elif t == 'connect':
                other = CLIENTS.get(m.get('to'))
                if not other: me.send({'t': 'error', 'type': 'peer-unavailable'}); continue
                me.peers.add(other.id); other.peers.add(me.id)
                other.send({'t': 'connection', 'from': me.id, 'label': m.get('label')})
                me.send({'t': 'accepted', 'from': other.id, 'label': m.get('label')})
            elif t in ('data', 'close'):
                other = CLIENTS.get(m.get('to'))
                if other: other.send({'t': t, 'from': me.id, 'label': m.get('label'), 'd': m.get('d')})
    except (OSError, ValueError):
        pass
    finally:
        with LOCK:
            if me.id and CLIENTS.get(me.id) is me: del CLIENTS[me.id]
        for pid in me.peers:                              # everyone it was talking to hears it's gone
            other = CLIENTS.get(pid)
            if other:
                for label in ('r', 'u'): other.send({'t': 'close', 'from': me.id, 'label': label})


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can map .js to text/plain in the registry, which stops ES modules from loading: set the types here
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf',
                      '.glb': 'model/gltf-binary', '.wav': 'audio/wav', '.json': 'application/json'}
    # TCP_NODELAY: without it Nagle's algorithm holds each small relay message back until the last one is ACKed
    # (and the other side delays its ACKs), adding tens of milliseconds to every input packet
    disable_nagle_algorithm = True

    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def do_GET(self):
        path = self.path.split('?')[0]
        if path.endswith('/relay') and self.headers.get('Upgrade', '').lower() == 'websocket':
            key = self.headers.get('Sec-WebSocket-Key', '')
            accept = base64.b64encode(hashlib.sha1((key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()).decode()
            self.protocol_version = 'HTTP/1.1'               # browsers (Firefox strictly) need "HTTP/1.1 101", not the 1.0 default
            self.send_response(101, 'Switching Protocols')
            self.send_header('Upgrade', 'websocket'); self.send_header('Connection', 'Upgrade')
            self.send_header('Sec-WebSocket-Accept', accept); self.end_headers()
            self.close_connection = True
            relay(self)
            return
        if path.endswith('/relay-info'):                  # lets the page know it can play online through this server
            body = b'{"relay":true}'
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(body))); self.end_headers()
            self.wfile.write(body); return
        if path == '/': path = self.path = '/index.html'
        if not path.startswith(ALLOWED) or path.endswith('/') or '..' in path:
            self.send_error(404); return
        super().do_GET()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')   # a plain reload always picks up edited files
        super().end_headers()

    def log_message(self, fmt, *args):
        if args and str(args[1])[0] in '45':          # only report missing files and errors
            super().log_message(fmt, *args)


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('8.8.8.8', 80)); ip = s.getsockname()[0]; s.close(); return ip
    except OSError:
        return None


if __name__ == '__main__':
    url = f'http://127.0.0.1:{PORT}/index.html'
    try:
        srv = http.server.ThreadingHTTPServer(('0.0.0.0' if PUBLIC else '127.0.0.1', PORT), Handler)
        srv.daemon_threads = True
    except OSError:
        print(f'Port {PORT} is already in use (a server may already be running). Opening {url}')
        if OPEN: webbrowser.open(url)
        sys.exit(0)
    print(f'Serving the game at {url}  (Ctrl+C to stop)')
    if PUBLIC:
        ip = lan_ip()
        print(f'Open to other machines: on your network at http://{ip}:{PORT}/ ; over the internet at http://<your public IP>:{PORT}/'
              f' once TCP port {PORT} is forwarded to {ip or "this PC"}. Online matches from these pages go through this server.')
    if OPEN: threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')
