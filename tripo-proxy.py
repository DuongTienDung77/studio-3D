#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# NEONMESH Studio - Local Tripo Proxy (chay tren may ca nhan, khong can Vercel)
# Dung khi mo app bang file:// hoac localhost ma chua deploy Vercel.
# Chay:  python tripo-proxy.py        (cong mac dinh 8788)
# Giao thuc giong /api/ai-proxy tren Vercel: POST JSON envelope {provider:'tripo',...}
# Bao mat: KHONG luu API key, chi chuyen tiep. Lang nghe 127.0.0.1 (khong mo ra mang).

import base64
import json
import sys
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
import urllib.request
import urllib.error

UPSTREAM = 'https://openapi.tripo3d.ai'
ALLOWED_DOWNLOAD_HOSTS = ('tripo3d.ai', 'ai-tripos.com')


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_POST(self):
        try:
            length = int(self.headers.get('Content-Length') or 0)
            payload = json.loads(self.rfile.read(length) or b'{}')
        except Exception as e:
            return self._json(400, {'error': 'JSON loi: %s' % e})
        try:
            if payload.get('mode') == 'download':
                return self._download(payload)
            if payload.get('provider') != 'tripo':
                return self._json(400, {'error': 'provider phai la "tripo"'})
            return self._tripo(payload)
        except Exception as e:
            return self._json(500, {'error': str(e)})

    def _download(self, p):
        u = urlparse(p.get('targetUrl') or '')
        host = u.hostname or ''
        if not any(host == h or host.endswith('.' + h) for h in ALLOWED_DOWNLOAD_HOSTS):
            return self._json(400, {'error': 'Host khong duoc phep: %s' % host})
        req = urllib.request.Request(p.get('targetUrl'))
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                data = r.read()
                ctype = r.headers.get('Content-Type', 'application/octet-stream')
        except urllib.error.HTTPError as e:
            return self._json(e.code, {'error': 'Tai model loi: HTTP %s' % e.code})
        except Exception as e:
            return self._json(502, {'error': str(e)})
        self.send_response(200)
        self._cors()
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _tripo(self, p):
        api_key = p.get('apiKey') or ''
        if not api_key:
            return self._json(400, {'error': 'Thieu Tripo API Key.'})
        path = p.get('path') or '/'
        if not path.startswith('/'):
            path = '/' + path
        if not path.startswith('/v3/'):
            return self._json(400, {'error': 'Chi cho phep path /v3/*'})
        method = (p.get('method') or 'GET').upper()
        headers = {'Authorization': 'Bearer ' + api_key}
        data = None
        f = p.get('file')
        if f and f.get('base64'):
            boundary = 'nm' + uuid.uuid4().hex
            pre = ('--%s\r\nContent-Disposition: form-data; name="file"; filename="%s"\r\n'
                   'Content-Type: %s\r\n\r\n' % (boundary, f.get('name') or 'upload.png',
                                                 f.get('mime') or 'image/png')).encode()
            post = ('\r\n--%s--\r\n' % boundary).encode()
            data = pre + base64.b64decode(f['base64']) + post
            headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary
        elif p.get('body') is not None:
            data = json.dumps(p['body']).encode()
            headers['Content-Type'] = 'application/json'
        req = urllib.request.Request(UPSTREAM + path,
                                     data=data if method != 'GET' else None,
                                     headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                status, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, raw = e.code, e.read()
        except Exception as e:
            return self._json(502, {'error': str(e)})
        try:
            parsed = json.loads(raw.decode('utf-8'))
        except Exception:
            parsed = {'raw': raw[:2000].decode('utf-8', 'replace')}
        self._json(200, {'status': status, 'data': parsed})

    def _json(self, code, obj):
        raw = json.dumps(obj).encode('utf-8')
        self.send_response(code)
        self._cors()
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8788
    print('NEONMESH Tripo Proxy: http://localhost:%d -> %s' % (port, UPSTREAM))
    print('Dung Ctrl+C de tat. Dan dia chi http://localhost:%d vao o Custom URL trong Settings.' % port)
    try:
        ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
    except KeyboardInterrupt:
        print('\nDa tat proxy.')
