# NEONMESH Studio — AI 3D Generator (BYOK)

Studio web tĩnh tạo model 3D từ prompt/ảnh bằng **Tripo 3D v3**, có **agent Gemini** tự nâng cấp prompt, viewer **Three.js** và **Key Vault** (chép key / lưu key / xóa key) — 100% BYOK (Bring Your Own Key), không backend lưu trữ.

> Repo: `https://github.com/duongtiendung77/studio-3D` · Deploy: Vercel (free)

---

## 1. Cấu trúc

```
studio-3D/
├── index.html        # Toàn bộ app (UI + agent + viewer + key vault)
├── vercel.json       # Rewrite + CORS headers cho /api/*
├── api/
│   └── ai-proxy.js   # Vercel Function: cầu nối chống CORS (Gemini/OpenAI/DeepSeek/Claude/Custom/Tripo)
├── tripo-proxy.py    # (Tuỳ chọn) proxy local chạy máy cá nhân khi chưa deploy
└── README.md
```

## 2. GitHub — repo `duongtiendung77/studio-3D`

Code đã được đẩy lên **https://github.com/duongtiendung77/studio-3D** (branch `main`) gồm 5 file ở mục 1.

Muốn làm việc trên máy cá nhân:

```bash
git clone https://github.com/duongtiendung77/studio-3D.git
cd studio-3D
```

## 3. Deploy Vercel

1. Mở **https://vercel.com/new** → **Import Git Repository** → chọn `duongtiendung77/studio-3D`.
2. Giữ nguyên mọi setting (Framework Preset: **Other**). **Không cần** biến môi trường nào — key nằm ở người dùng (BYOK).
3. Bấm **Deploy** → ~30s có link `https://studio-3d-xxxx.vercel.app`.

`api/ai-proxy.js` tự động chạy như một Vercel Function tại `/api/ai-proxy` — mọi request tới hãng AI đi qua đây để tránh lỗi CORS. Vercel Function không lưu key, không log key: nó chỉ nhận JSON `{provider, apiKey, ...}` và chuyển tiếp.

## 4. Key Vault — chép key / lưu key / xóa key

Bấm nút **⚙** trên topbar để mở **KEY VAULT & CÀI ĐẶT**. Mỗi hãng (Gemini, Tripo 3D, OpenAI, DeepSeek, Claude, Custom) có một hàng 5 nút:

| Nút | Chức năng |
|---|---|
| **📋 DÁN** | Dán key từ clipboard vào ô nhập |
| **💾 LƯU** | Lưu key vào vault trên máy (localStorage, mã hóa nhẹ bằng XOR + salt thiết bị) |
| **📄 CHÉP** | Copy key ra clipboard (để chuyển sang máy/thiết bị khác) |
| **🗑 XÓA** | Xóa sạch key của hãng đó khỏi vault |
| **⚡ TEST** | Gọi thử API thật để xác nhận key hoạt động (Tripo test = xem số dư) |

Kèm theo:

- **👁 nút con mắt** — ẩn/hiện key trong ô nhập.
- **Chấm màu trên topbar** — xanh lá = Gemini key đã lưu, xanh cyan = Tripo key đã lưu.
- **Chip số dư** trên topbar — hiện credit + USD của tài khoản Tripo (bấm để refresh).
- **🔑 XEM VAULT JSON** — xuất toàn bộ vault (đã giải mã) để sao lưu/chuyển máy.
- **☢ XÓA TOÀN BỘ** — wipe vault + asset library cục bộ.

Key **chỉ nằm trong trình duyệt của bạn**, không được gửi đến server nào ngoài hãng AI tương ứng.

## 5. Cách dùng

1. Mở app → **⚙** → dán + LƯU key `Gemini` và `Tripo` → bấm **TEST** cho từng key.
2. Tab **AGENT**: viết ý tưởng (vd *“robot mecha dinosaur, glowing core”*) → Gemini viết lại thành prompt chuyên nghiệp → Tripo tạo task → theo dõi % ngay viewport → model GLB tự nạp vào viewer.
   - Lệnh nhanh: `/balance` xem số dư · `/help` · `/raw <prompt>` tạo trực tiếp không nâng cấp.
   - Nút 📎 gắn ảnh tham chiếu → chuyển sang image-to-model.
3. Tab **TẠO 3D**: tạo thủ công — TEXT→3D hoặc IMAGE→3D, chọn `texture_quality`, `model version` (v3.1 / P1 / P2), `face_limit`, texture/PBR; nút ✨ nâng cấp prompt bằng Gemini.
4. **ASSETS**: thư viện model (search, lọc READY/RUNNING/FAILED), bấm card để xem lại, tải GLB, xóa.
5. **Viewport**: kéo-thả file `.glb` bất kỳ để xem; wireframe / auto-rotate / chụp PNG / fullscreen.

## 6. API Tripo v3 đang dùng

| Endpoint | Mục đích |
|---|---|
| `POST /v3/generation/text-to-model` | Tạo model từ prompt |
| `POST /v3/generation/image-to-model` | Tạo model từ ảnh (`input` = file_token) |
| `POST /v3/files` | Upload ảnh tham chiếu (multipart `file`) |
| `GET /v3/tasks/{task_id}` | Polling `status` / `progress` / `output.model_url` |
| `GET /v3/account/balance` | Số dư credit |

Base: `https://openapi.tripo3d.ai` — auth `Authorization: Bearer <key>`.

## 7. Chạy local (khi chưa deploy)

Do CORS, mở thẳng `index.html` bằng `file://` sẽ không gọi được API. Hai cách:

- **Cách khuyến nghị**: deploy Vercel như mục 3.
- **Proxy local**: `python tripo-proxy.py` (cổng 8788) → trong app, **⚙ → PROXY URL** đổi thành `http://localhost:8788`. Proxy chỉ chuyển tiếp, không lưu key, lắng nghe `127.0.0.1`.

## 8. Xử lý sự cố

| Hiện tượng | Nguyên nhân / cách xử lý |
|---|---|
| Toast “Proxy URL…” | App đang chạy `file://` — deploy Vercel hoặc bật `tripo-proxy.py` |
| TEST Gemini lỗi 400 | Key sai / model không còn — đổi model ở ⚙ (mặc định `gemini-2.5-flash`) |
| TEST Tripo lỗi 401 | Key `tsk_...` sai hoặc hết hạn — chép lại từ studio.tripo3d.ai |
| Model không hiện sau khi xong | Bấm card trong ASSETS để nạp lại; link Tripo chỉ giữ 7 ngày (`files_expired`) |
| Đổi máy mất key | Dùng **📄 CHÉP** / **🔑 XEM VAULT JSON** ở máy cũ, DÁN + LƯU ở máy mới |
