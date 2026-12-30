# Local test bench. Holds the files the test or preview page publishes in memory, and serves them like GitHub Pages would.
import http.server, os
HERE = os.path.dirname(os.path.abspath(__file__)); UP = os.path.join(HERE, '..')
FILES = {'/': (HERE, 'test.html', 'text/html'), '/preview': (HERE, 'preview.html', 'text/html'), '/sample.mjs': (HERE, 'sample.mjs', 'text/javascript'),
         '/core.mjs': (UP, 'core.mjs', 'text/javascript'), '/banner-clicks.liquid': (UP, 'banner-clicks.liquid', 'text/plain')}
site = {}

class H(http.server.BaseHTTPRequestHandler):
    def send(self, code, body, kind):
        self.send_response(code); self.send_header('Content-Type', kind + '; charset=utf-8'); self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        p = self.path.split('?')[0]
        if p in FILES: return self.send(200, open(os.path.join(*FILES[p][:2]), 'rb').read(), FILES[p][2])
        folder, _, name = p[1:].partition('/')
        if folder in ('sample', 'check') and not name:
            page = open(os.path.join(UP, 'page.html'), encoding='utf-8').read().replace('<span id="sync"', '<span class="tag on">Preview with sample numbers</span><span id="sync"')
            return self.send(200, page.encode(), 'text/html')
        if (folder, name) in site: return self.send(200, site[folder, name], 'application/octet-stream')
        self.send(404, b'', 'text/plain')
    def do_POST(self):
        folder, _, name = self.path[1:].partition('/')
        site[folder, name] = self.rfile.read(int(self.headers['Content-Length'])); self.send(200, b'', 'text/plain')
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', 8792), H).serve_forever()
