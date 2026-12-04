# Receives POSTed captures from the pose viewer: POST /<name> -> cap/<name>
import http.server, os, re
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cap')
class H(http.server.BaseHTTPRequestHandler):
    def cors(s): s.send_header('Access-Control-Allow-Origin', '*'); s.send_header('Access-Control-Allow-Headers', '*'); s.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
    def do_OPTIONS(s): s.send_response(204); s.cors(); s.end_headers()
    def do_POST(s):
        n = re.sub(r'[^\w.-]', '', s.path.strip('/')); b = s.rfile.read(int(s.headers['Content-Length']))
        open(os.path.join(D, n), 'wb').write(b); s.send_response(200); s.cors(); s.end_headers(); s.wfile.write(b'ok')
http.server.HTTPServer(('127.0.0.1', 8799), H).serve_forever()
