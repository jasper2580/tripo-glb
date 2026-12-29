# Tripo 随手看 · 手机端一键 3D 工具

在手机上粘贴一个 Tripo3D 分享链接 → **在线 3D 预览** → **导出 GLB / 截图 / 系统分享**。

移动优先设计，支持添加到主屏幕与离线复用（PWA + Service Worker），触摸手势旋转缩放；模型全程在浏览器内处理，不上传任何文件。

> 仓库总览、快速开始与贡献指南见根目录 [`../README.md`](../README.md)。

---

## 目录

- [功能特性](#功能特性)
- [工作原理](#工作原理)
- [快速开始](#快速开始)
- [三种运行方式](#三种运行方式)
- [使用说明](#使用说明)
- [代理接口约定](#代理接口约定)
- [Service Worker 与离线缓存](#service-worker-与离线缓存)
- [本地开发与自检](#本地开发与自检)
- [安全与隐私](#安全与隐私)
- [浏览器兼容性](#浏览器兼容性)
- [文件清单](#文件清单)
- [常见问题](#常见问题)
- [已知限制](#已知限制)
- [免责声明](#免责声明)

---

## 功能特性

| 功能 | 说明 |
| --- | --- |
| 一键解析 | 支持完整分享链接、裸模型 ID、甚至一整段文字里带链接；也支持直接粘贴 `.glb` 直链 |
| 在线预览 | Three.js + MeshoptDecoder；自动旋转 / 线框 / 半透明 X 光 / 边线高亮 / 地面网格 / 曝光 / 光照 / 三套背景 / 重置视角 |
| 通用标准 GLB | 用 `GLTFExporter` **在浏览器内**解码 meshopt 并还原量化属性，产出真正零扩展 GLB，Blender 等可直接打开（示例模型约 55 MB，原开发设备实测 15 秒左右） |
| 轻量 GLB | 直接从 CDN 取原始 13 MB 压缩版，最快；需支持 meshopt 扩展的查看器 |
| 保存预览图 | 保存当前 3D 画面为 PNG（仅画布内容，不含界面浮层） |
| 系统分享 | 优先分享最近一次导出的文件，否则分享标题与链接；不支持时自动降级下载 |
| 复制 | 模型直链 / 原始分享链接 |
| 历史记录 | `localStorage` 保存最近 12 条（名称、UUID、封面、分享链接、时间），支持单条删除与清空，点一下重新加载 |
| 代理设置 | 自定义代理地址、一键测试通道、自动公共代理兜底 |
| PWA | 提供 Web App Manifest、图标与 Service Worker，可「添加到主屏幕」全屏运行，并在离线时回退缓存 |
| 可访问性 | 允许双指缩放；弹层使用 `role="dialog"` / `aria-modal` 并在打开、关闭时管理焦点；支持 `Esc` 关闭面板与侧边栏；Toast 使用 `aria-live` |

---

## 工作原理

```mermaid
flowchart LR
    A["手机浏览器 H5<br/>index.html + app.js"] -->|"粘贴分享链接 / 模型 ID"| B{"网络通道"}
    B -->|"Node / PHP 自建代理"| C["Tripo3D 详情 API"]
    B -.->|"纯静态兜底"| D["第三方公共 CORS 代理"]
    C --> E["模型详情 JSON<br/>含 data.model_url"]
    D --> E
    E --> A
    A -->|"CDN 直连下载 GLB"| F["模型文件 13 MB 左右"]
    F --> G["Three.js + Meshopt 渲染"]
    G --> H["标准 GLB / 轻量 GLB / PNG / 系统分享"]
```

- **需要代理的只有详情 JSON**：详情接口未开放 CORS，浏览器无法直连；模型 GLB 由 Tripo3D CDN 直连下载，不经过本项目的服务器。
- **模型转换在本地**：标准 GLB 导出由浏览器内的 `GLTFExporter` 完成，不依赖服务端算力。
- **无构建步骤**：前端使用原生 ES Modules 与 Import Maps，`vendor/` 内已包含所需 Three.js 模块，修改代码后刷新即可，无需打包。

---

## 快速开始

环境要求：**Node.js ≥ 18**（使用内置 `fetch` / `AbortSignal.timeout`，无需 `npm install`）。

```bash
cd tripo-mobile
node server.js                 # 默认 0.0.0.0:8788
PORT=9000 node server.js       # 改端口
HOST=127.0.0.1 node server.js  # 仅本机可访问
```

- 电脑本机访问：<http://localhost:8788/>
- 手机与电脑同一 Wi-Fi 时，访问 `http://<电脑局域网IP>:8788/`
- PowerShell 设置环境变量：`$env:PORT=9000; node server.js`

> 默认监听 `0.0.0.0` 且**没有鉴权**，同一局域网内的设备都能访问；请只在可信网络下使用，或通过 `HOST=127.0.0.1` + 反向代理对外提供服务。

---

## 三种运行方式

### ① Node 服务（功能完整，推荐本地/服务器）

`server.js` 同时承担静态托管与同源代理，零第三方依赖：

- 静态资源：`index.html`、`app.js`、`app.css`、`sw.js`、`vendor/`、`demo.glb`、图标与 manifest
- 代理接口：`/api/health`、`/api/detail`、`/api/glb`
- 仅接受 `GET` / `HEAD` / `OPTIONS`，其它方法返回 `405` 并附带 `Allow` 响应头
- 响应带 `X-Content-Type-Options: nosniff` 与 `Referrer-Policy: no-referrer`；静态资源默认 `Cache-Control: no-store`，`.glb` 单独设为 `public, max-age=86400`
- 启动时校验 `PORT` 为 1–65535 的整数；端口占用、静态文件读取失败、非法请求路径均有明确错误处理，不会导致进程崩溃
- 启动自检：`npm run check`（依次检查 `server.js` 与 `sw.js` 语法）

放到公网时建议前置 Nginx 并启用 HTTPS（PWA 安装、剪贴板 API、文件系统 API 都需要安全上下文）：

```nginx
server {
    listen 443 ssl http2;
    server_name example.com;

    # ssl_certificate / ssl_certificate_key ...

    location / {
        proxy_pass http://127.0.0.1:8788;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 180s;   # 大模型 GLB 转发耗时较长
    }
}
```

此时 Node 进程以 `HOST=127.0.0.1 PORT=8788 node server.js` 启动即可。

### ② PHP 单文件（最贴合自己的 PHP 空间）

只上传 **`proxy.php`** 到任意支持 PHP 的站点（不需要和 H5 同目录），然后在页面「设置 → 代理地址」里填：

```text
https://你的域名/路径/proxy.php?action=
```

H5 本身（`index.html` / `app.js` / `app.css` / `vendor/` / `demo.glb`）可以放在任意静态托管上，包括你自己的平台。两者分开也能用，因为代理接口带了 `Access-Control-Allow-Origin: *`。

- 环境要求：PHP 7.4+（推荐 8.x），具备 `curl` 扩展或开启 `allow_url_fopen`，服务器允许出站 HTTPS
- `proxy.php` 仅接受 `GET` / `HEAD` / `OPTIONS`，其它方法返回 `405`
- 同目录部署时也可以在代理地址里填相对路径 `./proxy.php?action=`

### ③ 纯静态（零后端，功能受限）

把整个 `tripo-mobile/` 文件夹丢到静态托管即可。此时内置示例、GLB 直链、预览、导出、历史全部可用；

「粘贴分享链接自动解析」会按以下顺序回退：

1. 同源代理 `{base}health` 检测（若存在自建代理则优先使用）
2. 浏览器直连 Tripo3D 详情接口（多数浏览器会被 CORS 拦截）
3. 依次尝试 3 个公共跨域代理（`api.allorigins.win`、`api.codetabs.com`、`corsproxy.io`）

公共代理速度慢、依赖第三方且不保证可用，只建议作为临时兜底。

**为什么需要代理**：Tripo3D 详情接口 `api-cn.tripo3d.com` 没有开放 CORS，浏览器不能跨域直连。代理只转发**几 KB 的 JSON**；模型 GLB 由 CDN（`access-control-allow-origin: *`）直接发到手机，不经过代理，也不占用服务器带宽（仅当 CDN 直连失败时由 `glb` 接口兜底）。

---

## 使用说明

1. 用任意一种方式把页面跑起来，手机浏览器打开网址。
2. 在顶部输入框「粘贴」分享链接，自动或手动点「解析」。
3. 模型出现后：单指旋转、双指缩放/平移。
4. 点左上角菜单打开侧边栏，按需进入「预览控制 / 导出与分享 / 历史记录 / 设置」。

### 输入与解析

- 支持完整 Tripo3D 分享链接、裸模型 UUID、包含链接的一整段文字（自动提取第一个 UUID），以及 `.glb` 直链。
- 页面默认停留在空状态，**不会自动加载模型**；点「① 试试示例模型」可加载内置 `demo.glb`（约 13 MB，离线可用）。
- 支持从其他 App 通过深链直接进入：`…/index.html?url=<分享链接>` 或 `?share=<分享链接>`，可以存成桌面快捷方式。
- 粘贴事件会自动触发解析；剪贴板按钮在非安全上下文（如局域网 HTTP）可能被浏览器拒绝，此时请手动长按粘贴。

### 预览控制

- **统计**：顶点、三角面、材质、贴图数量。
- **视角**：重置、正面、侧面、顶部。
- **旋转**：自动旋转开关与速度（0.2–3.0）。
- **显示**：线框模式、半透明（X 光）、边线高亮、地面网格。
- **光照与背景**：曝光亮度（0.3–2.2）、光照强度（0.3–2.2）；背景提供深邃 / 星云 / 明亮三套主题。

### 导出与分享

- **通用标准 GLB**：在浏览器内克隆场景，将 `normalized` 的量化属性（含交错缓冲）还原为 `Float32`，再交给 `GLTFExporter` 输出二进制 GLB，确保产物不再声明 `KHR_mesh_quantization`。
- **轻量 GLB（原始）**：直接下载 CDN 上的压缩版本；若 CDN 直连失败，会回退到自建代理的 `glb` 接口。
- **保存预览图**：导出当前渲染画布的 PNG。
- **系统分享**：通过 Web Share API 分享；已导出文件时优先分享文件，否则分享标题与链接，不支持时降级为下载或导出轻量 GLB。
- **复制**：模型直链 / 原始分享链接。
- 下载优先使用 File System Access API（`showSaveFilePicker`，Chromium 桌面/Android），不可用时降级为 `<a download>`；iOS 上若下载无反应，请改用「系统分享」或长按新打开的文件页面选择存储。

### 历史记录

- 存储键：`tripo_mobile_history`（`localStorage`），最多保留最近 12 条。
- 记录仅包含模型名称、UUID、封面、分享链接与时间，**不保存**带 `auth_key` 签名的 CDN 直链，点击时会重新解析，减少敏感参数与无效数据残留。
- CDN 直链带 `auth_key` 签名会过期，点击旧记录加载失败时重新粘贴分享链接解析即可。
- 可单条删除或一键清空；`localStorage` 读写已做异常捕获，隐私模式或禁用存储时不会导致页面崩溃。

### 设置（网络通道）

- 页面启动时请求 `{base}health` 检测通道，并在顶部显示状态徽标（「同源代理」/「PHP 代理」/「公共代理」）。
- 代理地址留空表示使用默认 `/api/`；PHP 风格地址需包含 `action=`（如 `https://域名/proxy.php?action=`），前端会自动追加 `action=detail&id=…`。
- 代理地址保存在 `localStorage` 的 `tripo_mobile_proxy_base` 键中；「恢复默认」会清除它。

---

## 代理接口约定

前端「设置」里的地址叫 `base`，两种风格自动识别：

| 风格 | `base` 填什么 | 详情请求示例 |
| --- | --- | --- |
| Node `server.js` | 留空或 `/api/` | `/api/detail?id=<UUID>` |
| PHP `proxy.php` | `https://域名/proxy.php?action=` | `proxy.php?action=detail&id=<UUID>` |

### 接口列表

| 接口 | 方法 | 成功响应 | 失败响应 |
| --- | --- | --- | --- |
| `{base}health` | `GET` / `HEAD` | `{"ok":true,"proxy":true,"runtime":"node"\|"php"}` | 非 JSON 或网络错误时前端视为不可用 |
| `{base}detail?id=<UUID>` | `GET` / `HEAD` | 官方详情 JSON 原样透传（必须包含 `data.model_url`） | `{"ok":false,"error":"..."}`，状态码 `400` / `404` / `502` |
| `{base}glb?url=<CDN 直链>` | `GET` / `HEAD` | `model/gltf-binary` 二进制，带 `Content-Disposition: attachment; filename="model.glb"` | 同上，另含 `403`（域名不在白名单） |

`detail` 错误码约定：`400` 模型 ID 非 36 位 UUID；`404` 模型未公开、链接失效或需要登录；`502` 上游异常 / 超时 / 返回非 JSON / 发生重定向。

### 调用示例

```bash
# 健康检查
curl http://localhost:8788/api/health
# {"ok":true,"proxy":true,"runtime":"node"}

# 获取详情（id 为 36 位 UUID）
curl "http://localhost:8788/api/detail?id=00000000-0000-0000-0000-000000000000"

# 转发 GLB（仅允许 Tripo3D 域名）
curl -OJ "http://localhost:8788/api/glb?url=https%3A%2F%2Fexample.tripo3d.com%2Fmodel.glb"
```

PHP 版本将路径换成 `https://你的域名/proxy.php?action=health`、`...?action=detail&id=...`、`...?action=glb&url=...`。

---

## Service Worker 与离线缓存

`sw.js` 仅在安全上下文（HTTPS 或 localhost）下注册，注册失败会被静默忽略，不影响局域网 HTTP 访问。

| 资源类型 | 策略 | 说明 |
| --- | --- | --- |
| 导航请求（HTML） | 网络优先，失败回退缓存 | 离线时回退缓存的 `index.html` |
| 应用壳：`app.js` / `app.css` / `manifest.webmanifest` | 网络优先 | 在线时总是拉取最新版本；离线回退缓存 |
| `vendor/*`、图标、`demo.glb` 等静态资源 | 缓存优先 | 首次成功请求后写入缓存，后续直接从缓存读取 |
| 同源 `/api/*` | 不拦截 | 始终直连网络，避免缓存代理响应 |
| 第三方请求（Tripo3D API / CDN） | 不拦截 | 由浏览器直接处理 |

- 预缓存列表：应用壳 + `vendor/` 下全部 8 个模块（约 1.4 MB），不预缓存 13 MB 的 `demo.glb`，而是在首次加载示例时按需缓存。
- 更新机制：应用壳走网络优先，正常在线刷新即可获取新版本；若调整了缓存策略、路径或预缓存列表，请递增 `sw.js` 顶部的 `CACHE_VERSION`，激活阶段会自动清理旧版本缓存。
- 带 `Range` 请求头的请求不会被拦截，避免与媒体/大文件分段请求冲突。
- 离线可用范围：已经访问并缓存过的应用壳、`vendor/`、图标与 `demo.glb`；**解析新的分享链接仍然需要联网**。
- 如需彻底重置缓存：在浏览器开发者工具「Application → Storage」清除站点数据，或取消 Service Worker 注册。

---

## 本地开发与自检

本项目没有构建步骤，也没有 npm 运行时依赖：

```bash
cd tripo-mobile
npm run check        # 检查 server.js 与 sw.js 语法
node server.js       # 启动本地服务
```

修改前端代码后直接刷新浏览器即可；调试 Service Worker 时建议在开发者工具中勾选「Update on reload」或手动执行「Unregister」。

提交前建议按以下清单自检：

1. `node --check server.js`、`node --check sw.js` 通过；`app.js` 可用 `node --check` 检查（需按 ES Module 解析，例如复制为 `.mjs` 后检查）。
2. `package.json`、`manifest.webmanifest` 为合法 JSON。
3. 首页能正常渲染空状态，顶栏通道徽标显示「同源代理」或「PHP 代理」。
4. 「试试示例模型」能加载并显示顶点 / 三角面统计；旋转、缩放、视角切换、线框与背景切换正常。
5. 侧边栏可打开，点击「导出与分享」后面板获得焦点，`Esc` 能关闭并把焦点交还给菜单按钮。
6. 粘贴公开分享链接可解析并加载；无网络或代理时给出明确错误提示。
7. 标准 GLB、轻量 GLB、预览图导出与系统分享可用；历史记录新增、删除、清空正常。
8. 离线刷新后应用壳能从缓存恢复；浏览器控制台无报错与无障碍警告。

> 本地验证记录（Node.js 20）：`server.js` / `app.js` / `sw.js` 语法检查通过；HTTP 实测 `GET /api/health` 返回 `runtime: "node"`，`HEAD /`、`OPTIONS` 返回正确状态，`POST` 返回 `405`，非法 UUID 返回 `400`，非白名单 `glb` 域名返回 `403`，未知接口返回 `404`，路径穿越返回 `403`；浏览器端示例模型加载（996,392 顶点 / 1,873,498 三角面）、Service Worker 接管、弹层焦点管理与 `Esc` 关闭均正常，控制台无报错。

---

## 安全与隐私

### 代理安全设计

- **UUID 校验**：`detail` 只接受标准 36 位 UUID，官方地址由服务端拼接，避免任意 URL 注入。
- **域名白名单**：`glb` 仅放行 `tripo3d.com`、`tripo3d.ai`、`tripo3d.cn` 及其子域名，杜绝 SSRF。
- **禁止重定向跟随**：Node 使用 `redirect: 'manual'`，PHP 关闭 `CURLOPT_FOLLOWLOCATION` / `follow_location`，防止白名单域名 302 跳转到内网地址绕过校验。
- **方法限制**：仅允许 `GET` / `HEAD` / `OPTIONS`，其它方法返回 `405`。
- **响应头加固**：统一附加 `X-Content-Type-Options: nosniff` 与 `Referrer-Policy: no-referrer`；静态文件服务已做路径穿越校验（`path.resolve` + 根目录前缀检查）。
- **异常处理**：请求处理器整体包裹异常捕获，非法 URL 返回 `400` 而不是让进程崩溃；静态文件流错误会返回 `500` 或安全销毁响应。
- **超时控制**：详情请求 25 秒、GLB 转发 120 秒；PHP 侧另有 12 秒连接超时。
- **无状态**：代理不落盘、不记录模型内容，也没有任何内置账号或密钥。

### 隐私说明

- 模型解析、渲染、转换与导出全部在浏览器本地完成，不上传模型文件。
- 历史记录、代理地址仅存于浏览器 `localStorage`，不会发送到本项目的任何服务器；历史记录不保存带签名的 CDN 直链。
- Service Worker 只缓存同源静态资源，不缓存 `/api/*` 响应，也不会向第三方上传数据。
- 纯静态模式在无自建代理时，会把官方详情 API 地址交给第三方公共 CORS 代理，请自行评估隐私与可用性。
- 请只处理你有权使用的模型，遵守 Tripo3D 的服务条款。

### 公网部署建议

`server.js` 与 `proxy.php` **没有鉴权与限流**，CORS 为 `*`。部署到公网时建议：

1. 使用 HTTPS 与反向代理，按需增加访问控制（Basic Auth / Token / IP 白名单）。
2. 在反向代理或 WAF 层对 `/api/*` 做速率限制，避免被当作免费代理或被打满出站带宽。
3. 不要将 `glb` 白名单扩大到非 Tripo3D 域名；不要开启上游重定向跟随。

---

## 浏览器兼容性

| 能力 | 要求 / 说明 |
| --- | --- |
| 基础运行 | 支持 Import Maps 与 ES Modules 的现代浏览器：Chrome / Edge 89+、Safari 16.4+、Firefox 108+ |
| 3D 渲染 | 需要 WebGL（Three.js r160） |
| 安装到主屏幕 / 离线缓存 | 需要 HTTPS 或 localhost；已内置 manifest、图标与 Service Worker，首次访问后应用壳与静态资源可离线复用（解析新链接仍需联网） |
| 文件保存对话框 | Chromium 系浏览器支持 `showSaveFilePicker`；其它浏览器降级为 `<a download>` |
| 系统分享文件 | 需 `navigator.canShare({ files })` 支持（主要为移动端浏览器）；否则分享链接或降级下载 |
| 剪贴板读取 | 需要安全上下文与用户手势；否则提示手动粘贴 |

> 提示：项目使用原生 Import Maps 加载内置的 `three.module.js`，没有打包步骤，因此无法在过旧浏览器（不支持 Import Maps）中运行。

---

## 文件清单

```text
tripo-mobile/
├── index.html              # 页面结构、样式入口与内联 SVG 图标
├── app.css                 # 移动端样式与三套背景主题
├── app.js                  # 全部前端逻辑：解析 / 场景 / 导出 / 历史 / 设置
├── server.js               # 零依赖 Node 服务（静态托管 + 同源代理）
├── proxy.php               # 单文件 PHP 代理（可独立部署）
├── sw.js                   # Service Worker（应用壳网络优先 + 静态资源缓存）
├── package.json            # 启动脚本、元数据与 engines
├── manifest.webmanifest    # PWA 清单
├── icon-192.png            # PWA 图标 192×192
├── icon-512.png            # PWA 图标 512×512（兼作 maskable）
├── demo.glb                # 内置示例模型（约 13 MB，离线可看）
├── vendor/                 # Three.js r160 及所需模块，全部内置、无需联网
│   ├── three.module.js
│   ├── controls/OrbitControls.js
│   ├── environments/RoomEnvironment.js
│   ├── exporters/GLTFExporter.js
│   ├── libs/meshopt_decoder.module.js
│   ├── loaders/GLTFLoader.js
│   └── utils/BufferGeometryUtils.js、TextureUtils.js
└── README.md               # 本文件
```

Node 服务满足 `PORT` / `HOST` 环境变量约定，可直接交给发布脚本或进程管理器上线。

---

## 常见问题

**Q：解析时提示「无法获取模型信息」？**
A：通常是没有可用的同源代理。请使用 `node server.js` 启动，或把 `proxy.php` 部署到 PHP 空间并在「设置 → 代理地址」填入 `https://域名/proxy.php?action=`，然后点「测试通道」。纯静态下的公共代理随时可能失效。

**Q：模型加载失败 / 历史记录点开没反应？**
A：CDN 直链带 `auth_key` 签名且会过期。重新粘贴原始分享链接解析一次即可；如果仍失败，请确认模型仍是公开分享状态。

**Q：转换出的标准 GLB 有多大？为什么比较慢？**
A：标准 GLB 会把量化属性还原为 `Float32` 并内嵌贴图，体积通常明显大于压缩版（示例模型约 55 MB）。转换在浏览器内存中完成，低端机型可能较慢甚至内存不足。

**Q：手机上的查看器打不开「轻量 GLB」？**
A：轻量 GLB 是原始 meshopt 压缩模型，需要查看器支持 `EXT_meshopt_compression`。通用查看器请使用「通用标准 GLB」。

**Q：iOS 点击下载没反应？**
A：iOS 对 `<a download>` 和文件保存限制较多。请在导出后点「系统分享」保存到「文件」，或长按新打开的文件页面选择存储。

**Q：部署后无法「添加到主屏幕」或剪贴板按钮不可用？**
A：这些能力需要 HTTPS（或 localhost）安全上下文。请在反向代理上配置 HTTPS 证书。

**Q：代理能否改成转发其它域名？**
A：不建议。`glb` 白名单仅用于兜底转发 Tripo3D CDN；放宽白名单会引入 SSRF 风险，也违背本工具的最小权限设计。

**Q：修改了前端代码，为什么手机/浏览器还是旧版本？**
A：应用壳（HTML / JS / CSS）采用网络优先策略，在线刷新通常会拿到新版本；若此前离线访问过或浏览器 HTTP 缓存未更新，请在开发者工具中刷新 Service Worker / 清除站点数据。如果你改动了缓存策略或资源路径，请记得递增 `sw.js` 里的 `CACHE_VERSION`。

**Q：离线时还能做什么？**
A：可以打开页面、使用已缓存的 `demo.glb`、继续预览已加载过的模型并再次导出；但解析新的分享链接、下载新的远程模型需要联网。

**Q：为什么导出的 PNG 提示大小是 KB 而不是 MB？**
A：新版本已按字节数自动选择 `B / KB / MB` 单位，截图等小文件会显示为 KB。

---

## 已知限制

- 标准 GLB 转换属于内存密集操作，超大模型可能失败，请改用轻量 GLB 或桌面工具。
- 纯静态模式的公共代理速度慢、存在隐私与可用性风险，不保证成功。
- Service Worker 仅在 HTTPS / localhost 下注册；离线仅覆盖已缓存的资源，首次访问必须联网，且不同浏览器的缓存配额与清理策略不同。
- 不支持批量解析、模型编辑、压缩参数自定义等功能。
- 第三方 CDN 签名过期后需要重新解析分享链接。

---

## 免责声明

本项目为第三方辅助工具，与 Tripo3D 官方无隶属或合作关系。工具只读取公开分享页已下发给浏览器的数据，不绕过登录或权限校验；请只处理你有权使用的模型，并遵守 Tripo3D 的服务条款。因使用本工具产生的任何版权、账号或数据风险由使用者自行承担。

本仓库目前未声明开源许可证（`package.json` 标记为 `UNLICENSED`），默认保留所有权利。
