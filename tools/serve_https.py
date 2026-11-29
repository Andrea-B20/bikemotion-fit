#!/usr/bin/env python3
"""Server HTTPS locale per provare l'app sul telefono (la fotocamera nel browser richiede HTTPS).

Uso:  python3 tools/serve_https.py   (dalla cartella del progetto)
Poi sul telefono, connesso alla stessa rete Wi-Fi, apri l'indirizzo stampato e accetta l'avviso
sul certificato (è auto-firmato e generato sul tuo computer).
"""
import http.server, ssl, socket, subprocess, os, sys, functools

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8443
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CERT_DIR = os.path.join(ROOT, '.cert')
CERT, KEY = os.path.join(CERT_DIR, 'cert.pem'), os.path.join(CERT_DIR, 'key.pem')


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


def ensure_cert(ip):
    if os.path.exists(CERT) and os.path.exists(KEY):
        return
    os.makedirs(CERT_DIR, exist_ok=True)
    subprocess.run([
        'openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '825',
        '-keyout', KEY, '-out', CERT, '-subj', '/CN=BikeMotion locale',
        '-addext', f'subjectAltName=IP:{ip},IP:127.0.0.1,DNS:localhost',
    ], check=True, capture_output=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.webmanifest': 'application/manifest+json'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


if __name__ == '__main__':
    ip = lan_ip()
    ensure_cert(ip)
    httpd = http.server.ThreadingHTTPServer(('0.0.0.0', PORT), functools.partial(Handler, directory=ROOT))
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(CERT, KEY)
    httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
    print(f'\n  App mobile:  https://{ip}:{PORT}/mobile/')
    print(f'  App desktop: https://{ip}:{PORT}/\n')
    print('  Sul telefono accetta l\'avviso sul certificato (Safari: "Mostra dettagli" → "visita il sito").')
    print('  Ctrl+C per fermare.\n', flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
