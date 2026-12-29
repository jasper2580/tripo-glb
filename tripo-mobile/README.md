# Tripo 随手看 · 手机端一键 3D 工具

在手机上粘贴一个 Tripo3D 分享链接 → **在线 3D 预览** → **导出 GLB / 截图 / 系统分享**。

移动优先设计，支持添加到主屏幕（PWA），触摸手势旋转缩放；模型全程在浏览器内处理，不上传任何文件。

> 仓库总览、快速开始与贡献指南见根目录 [`../README.md`](../README.md)。

---

## 目录

- [功能特性](#功能特性)
- [快速开始](#快速开始)
- [三种运行方式](#三种运行方式)
- [使用说明](#使用说明)
- [代理接口约定](#代理接口约定)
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
| 历史记录 | `localStorage` 保存最近 12 条，支持单条删除与清空，点一下重新加载 |
| 代理设置 | 自定义代理地址、一键测试通道、自动公共代理兜底 |
| PWA | 提供 Web App Manifest 与图标，可「添加到主屏幕」全屏运行 |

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

- 静态资源：`index.html`、`app.js`、`app.css`、`vendor/`、`demo.glb`、图标与 manifest
- 代理接口：`/api/health`、`/api/detail`、`/api/glb`
- 仅接受 `GET` / `HEAD` / `OPTIONS`，其它方法返回 `405` 并附带 `Allow` 响应头
- 响应带 `X-Content-Type-Options: nosniff`；静态资源默认 `Cache-Control: no-store`，`.glb` 单独设为 `public, max-age=86400`
- 启动自检：`npm run check`（即 `node --check server.js`）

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
- 记录包含模型名称、UUID、封面、分享链接、模型直链与时间；CDN 直链带 `auth_key` 签名会过期，点击旧记录加载失败时重新粘贴分享链接解析即可。
- 可单条删除或一键清空。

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

## 安全与隐私

### 代理安全设计

- **UUID 校验**：`detail` 只接受标准 36 位 UUID，官方地址由服务端拼接，避免任意 URL 注入。
- **域名白名单**：`glb` 仅放行 `tripo3d.com`、`tripo3d.ai`、`tripo3d.cn` 及其子域名，杜绝 SSRF。
- **禁止重定向跟随**：Node 使用 `redirect: 'manual'`，PHP 关闭 `CURLOPT_FOLLOWLOCATION` / `follow_location`，防止白名单域名 302 跳转到内网地址绕过校验。
- **方法限制**：仅允许 `GET` / `HEAD` / `OPTIONS`，其它方法返回 `405`。
- **响应头加固**：统一附加 `X-Content-Type-Options: nosniff`；静态文件服务已做路径穿越校验（`path.resolve` + 根目录前缀检查）。
- **超时控制**：详情请求 25 秒、GLB 转发 120 秒；PHP 侧另有 12 秒连接超时。
- **无状态**：代理不落盘、不记录模型内容，也没有任何内置账号或密钥。

### 隐私说明

- 模型解析、渲染、转换与导出全部在浏览器本地完成，不上传模型文件。
- 历史记录、代理地址仅存于浏览器 `localStorage`，不会发送到本项目的任何服务器。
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
| 安装到主屏幕 | 需要 HTTPS 或 localhost；项目提供 manifest 与图标，但**未内置 Service Worker**，离线缓存能力取决于托管方式与浏览器缓存 |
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

---

## 已知限制

- 标准 GLB 转换属于内存密集操作，超大模型可能失败，请改用轻量 GLB 或桌面工具。
- 纯静态模式的公共代理速度慢、存在隐私与可用性风险，不保证成功。
- 未内置 Service Worker，离线能力有限；PWA 安装与高级 Web API 依赖 HTTPS。
- 不支持批量解析、模型编辑、压缩参数自定义等功能。
- 第三方 CDN 签名过期后需要重新解析分享链接。

---

## 免责声明

本项目为第三方辅助工具，与 Tripo3D 官方无隶属或合作关系。工具只读取公开分享页已下发给浏览器的数据，不绕过登录或权限校验；请只处理你有权使用的模型，并遵守 Tripo3D 的服务条款。因使用本工具产生的任何版权、账号或数据风险由使用者自行承担。

本仓库目前未声明开源许可证（`package.json` 标记为 `UNLICENSED`），默认保留所有权利。
