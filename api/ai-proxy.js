// File đặt tại: /api/ai-proxy.js trong dự án Vercel
// Cầu nối BYOK giúp gọi Gemini, OpenAI, DeepSeek, Claude, Custom không bị lỗi CORS
// MỚI: thêm provider "tripo" — chuyển tiếp mọi lệnh Tripo 3D v3 (tạo task, polling,
//       upload ảnh multipart, tải file model GLB) để app tĩnh chạy được không bị chặn CORS.
// Bảo mật: KHÔNG lưu trữ API Key trên server, chỉ chuyển tiếp trực tiếp tới hãng AI.

const TRIPO_BASE = 'https://openapi.tripo3d.ai';
// Chỉ cho phép tải file model từ các host chính thức của Tripo (tránh open-proxy)
const ALLOWED_DOWNLOAD_HOSTS = ['tripo3d.ai', 'ai-tripos.com'];

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const b = req.body || {};

    // ===== 0. Tripo 3D v3 — pass-through (JSON envelope) =====
    if (b.provider === 'tripo') {
      return await tripoPass(res, b);
    }

    const { provider, model, baseUrl, apiKey, systemPrompt, userPrompt, imageDataUrl } = b;
    if (!apiKey && provider !== 'ollama') {
      return res.status(400).json({ error: 'Thiếu API Key.' });
    }

    const cleanBase = (baseUrl || '').replace(/\/+$/, '');

    // 1. Google Gemini
    if (provider === 'gemini') {
      const base = cleanBase || 'https://generativelanguage.googleapis.com/v1beta';
      const url = `${base}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const parts = [{ text: userPrompt }];
      if (imageDataUrl && imageDataUrl.includes(',')) {
        const [meta, b64] = imageDataUrl.split(',');
        const mime = (meta.match(/data:(.*?);/) || [])[1] || 'image/jpeg';
        parts.push({ inlineData: { mimeType: mime, data: b64 } });
      }
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {})
        })
      });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: data.error?.message || 'Lỗi Gemini API' });
      return res.status(200).json({ text: data.candidates?.[0]?.content?.parts?.[0]?.text || '' });
    }

    // 2. Anthropic Claude
    if (provider === 'claude') {
      const base = cleanBase || 'https://api.anthropic.com/v1';
      const content = [{ type: 'text', text: userPrompt }];
      if (imageDataUrl && imageDataUrl.includes(',')) {
        const [meta, b64] = imageDataUrl.split(',');
        const mime = (meta.match(/data:(.*?);/) || [])[1] || 'image/jpeg';
        content.push({ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } });
      }
      const r = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model,
          max_tokens: 1500,
          system: systemPrompt || '',
          messages: [{ role: 'user', content }]
        })
      });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: data.error?.message || 'Lỗi Claude API' });
      return res.status(200).json({ text: data.content?.[0]?.text || '' });
    }

    // 3. OpenAI / DeepSeek / Custom (OpenAI-Compatible)
    const defaultBase = provider === 'deepseek' ? 'https://api.deepseek.com/v1' : 'https://api.openai.com/v1';
    const base = cleanBase || defaultBase;
    const userContent = imageDataUrl
      ? [{ type: 'text', text: userPrompt }, { type: 'image_url', image_url: { url: imageDataUrl } }]
      : userPrompt;

    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: userContent }
        ]
      })
    });
    const data = await r.json();
    if (!r.ok) return res.status(r.status).json({ error: data.error?.message || 'Lỗi OpenAI-compatible API' });
    return res.status(200).json({ text: data.choices?.[0]?.message?.content || '' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Lỗi nội bộ Vercel Proxy' });
  }
}

// ---------------------------------------------------------------------------
// Tripo pass-through: client gửi JSON envelope:
//   { provider:'tripo', apiKey, method:'GET'|'POST', path:'/v3/...',
//     body?: object (JSON API), file?: {name, mime, base64} (upload /v3/files),
//     mode?: 'download' + targetUrl (tải GLB từ CDN Tripo về client) }
// Trả về { status, data } với JSON API, hoặc stream nhị phân cho mode download.
// ---------------------------------------------------------------------------
async function tripoPass(res, b) {
  // Chế độ tải file model (binary) từ CDN Tripo
  if (b.mode === 'download') {
    let u;
    try { u = new URL(b.targetUrl || ''); } catch { return res.status(400).json({ error: 'targetUrl không hợp lệ' }); }
    const okHost = ALLOWED_DOWNLOAD_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h));
    if (!okHost) return res.status(400).json({ error: 'Host không được phép: ' + u.hostname });
    const r = await fetch(u.href);
    if (!r.ok) return res.status(r.status).json({ error: 'Tải model lỗi: HTTP ' + r.status });
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="model.glb"');
    return res.status(200).send(buf);
  }

  const apiKey = b.apiKey;
  if (!apiKey) return res.status(400).json({ error: 'Thiếu Tripo API Key.' });

  let path = b.path || '/';
  if (!path.startsWith('/')) path = '/' + path;
  if (!path.startsWith('/v3/')) return res.status(400).json({ error: 'Chỉ cho phép path /v3/* trên Tripo' });

  const method = (b.method || 'GET').toUpperCase();
  const headers = { 'Authorization': 'Bearer ' + apiKey };
  let body;

  if (b.file && b.file.base64) {
    // Dựng lại multipart/form-data từ base64 (upload ảnh cho image-to-model)
    const boundary = 'nm' + Math.random().toString(16).slice(2) + Date.now().toString(16);
    const pre = Buffer.from(
      '--' + boundary + '\r\n' +
      'Content-Disposition: form-data; name="file"; filename="' + (b.file.name || 'upload.png') + '"\r\n' +
      'Content-Type: ' + (b.file.mime || 'image/png') + '\r\n\r\n'
    );
    const post = Buffer.from('\r\n--' + boundary + '--\r\n');
    body = Buffer.concat([pre, Buffer.from(b.file.base64, 'base64'), post]);
    headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary;
  } else if (b.body !== undefined) {
    body = JSON.stringify(b.body);
    headers['Content-Type'] = 'application/json';
  }

  const r = await fetch(TRIPO_BASE + path, {
    method,
    headers,
    body: method === 'GET' ? undefined : body
  });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 2000) }; }
  return res.status(200).json({ status: r.status, data });
}
