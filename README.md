# tripo-glb

[![Three.js](https://img.shields.io/badge/Three.js-r160-000000?logo=three.js&logoColor=white)](https://threejs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A518-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![PHP](https://img.shields.io/badge/PHP-%E2%89%A57.4-777BB4?logo=php&logoColor=white)](https://www.php.net/)
[![PWA](https://img.shields.io/badge/PWA-ready-5A0FC8?logo=pwa&logoColor=white)](./tripo-mobile/manifest.webmanifest)

> 粘贴一个 Tripo3D 分享链接，在手机上直接 3D 预览，并把模型导出为通用 GLB。

`tripo-glb` 是一个**移动优先、零构建、零 npm 依赖**的 Web 小工具：前端基于 Three.js（全部依赖已内置在仓库中），后端只提供一个极轻量的转发代理。模型解析、渲染、格式转换与导出全部在浏览器本地完成，**不上传任何模型文件**。

## 功能特性

- **一键解析**：支持完整 Tripo3D 分享链接、裸模型 UUID，以及从一段文字中自动提取链接；也支持直接粘贴 `.glb` 直链。
- **移动端 3D 预览**：单指旋转、双指缩放/平移；自动旋转、线框、X 光、边线高亮、地面网格、曝光/光照调节、三套背景与快捷视角。
- **通用标准 GLB 导出**：在浏览器内解码 meshopt 并还原量化属性，产出零扩展的标准 GLB，Blender 等桌面软件可直接打开。
- **轻量 GLB 下载**：直接取回 CDN 上的原始压缩版模型（约 13 MB），速度最快。
- **分享与留档**：保存 PNG 预览图、调用系统分享、复制模型直链/原始分享链接、本地历史记录（最近 12 条）。
- **PWA**：提供 Web App Manifest、图标与 Service Worker，可「添加到主屏幕」全屏使用，并在 HTTPS / localhost 下离线复用已缓存的应用壳与资源。
- **三种部署形态**：Node 单文件服务、PHP 单文件代理、纯静态托管。

## 快速开始

环境要求：**Node.js ≥ 18**（`server.js` 使用内置 `fetch`，无需安装任何依赖）。

```bash
git clone https://github.com/jasper2580/tripo-glb.git
cd tripo-glb/tripo-mobile
node server.js
```

启动后默认监听 `0.0.0.0:8788`：

- 电脑本机访问：<http://localhost:8788/>
- 手机与电脑处于同一 Wi-Fi 时，访问 `http://<电脑局域网 IP>:8788/`

可通过环境变量覆盖监听地址与端口：

```bash
PORT=9000 HOST=127.0.0.1 node server.js
```

> Windows PowerShell 可使用 `$env:PORT=9000; node server.js`。

## 部署方式

| 方式 | 适用场景 | 需要上传 | 说明 |
| --- | --- | --- | --- |
| **Node 服务**（推荐） | 本地局域网 / 自有服务器 | 整个 `tripo-mobile/` | 静态托管 + 同源 `/api/` 代理，开箱即用 |
| **PHP 单文件** | 已有 PHP 虚拟主机 / 空间 | `proxy.php`，以及静态文件 | 代理与 H5 可分开部署，页面「设置 → 代理地址」填入 `https://你的域名/proxy.php?action=` |
| **纯静态** | GitHub Pages / 对象存储 / 任意静态托管 | 整个 `tripo-mobile/` | 无自建代理，自动回退直连与公共 CORS 代理，速度慢且不保证成功 |

更详细的部署说明、Nginx 反向代理示例与常见问题见 [`tripo-mobile/README.md`](./tripo-mobile/README.md)。

## 仓库结构

```text
tripo-glb/
├── README.md                  # 项目总览（本文件）
├── .editorconfig              # 编辑器格式约定
├── .gitattributes             # 换行符与二进制文件约定
├── .gitignore
└── tripo-mobile/              # 应用主体
    ├── index.html             # 页面结构
    ├── app.css                # 移动端样式
    ├── app.js                 # 全部前端逻辑（解析 / 渲染 / 导出 / 历史）
    ├── server.js              # 零依赖 Node 服务（静态 + 代理）
    ├── proxy.php              # 单文件 PHP 代理
    ├── sw.js                  # Service Worker（应用壳网络优先 + 静态资源缓存）
    ├── package.json           # 启动脚本与元数据
    ├── manifest.webmanifest   # PWA 清单
    ├── icon-192.png / icon-512.png
    ├── demo.glb               # 内置示例模型（约 13 MB）
    ├── vendor/                # Three.js r160 及所需模块（已内置）
    └── README.md              # 详细使用与部署文档
```

## 代理接口约定

前端通过「代理地址」决定请求路径，支持两种风格：

- Node 风格：`base` 留空或 `/api/` → `/api/detail?id=<UUID>`
- PHP 风格：`base` 为 `https://域名/proxy.php?action=` → `proxy.php?action=detail&id=<UUID>`

| 接口 | 方法 | 说明 |
| --- | --- | --- |
| `{base}health` | `GET` | 健康检查，返回 `{"ok":true,"proxy":true,"runtime":"node"\|"php"}` |
| `{base}detail?id=<UUID>` | `GET` | 服务端以固定官方地址请求 Tripo3D 详情并透传 JSON |
| `{base}glb?url=<CDN 直链>` | `GET` | 兜底转发 GLB 二进制，仅放行 Tripo3D 域名白名单 |

安全约定：`detail` 仅接受 36 位 UUID 并由服务端自行拼接官方地址；`glb` 仅放行 `tripo3d.com` / `tripo3d.ai` / `tripo3d.cn` 及其子域名；代理只接受 `GET` / `HEAD` / `OPTIONS`（其余返回 `405`），且**不跟随上游重定向**，避免白名单被重定向绕过；响应统一附加 `X-Content-Type-Options: nosniff` 与 `Referrer-Policy: no-referrer`。

## 安全与隐私

- 模型文件与导出结果只在手机浏览器内处理，**不会上传到任何服务器**。
- 代理只转发几 KB 的详情 JSON（以及 CDN 直连失败时兜底转发 GLB），不记录、不落盘。
- 历史记录仅保存在浏览器 `localStorage`（模型名称、UUID、封面、分享链接与时间，不保存带签名的 CDN 直链），可随时清空。
- `server.js` 与 `proxy.php` 默认无鉴权、CORS 开放，仅建议在可信局域网或受控环境下使用；若部署到公网，请在反向代理层增加访问控制、限流与 HTTPS。
- 纯静态模式在无自建代理时会把官方 API 地址交给第三方公共 CORS 代理，请自行评估隐私与可用性。

## 文档

- [tripo-mobile/README.md](./tripo-mobile/README.md)：完整使用指南、工作原理、部署方式、接口说明、Service Worker 缓存策略、本地自检、安全设计与常见问题。

## 参与贡献

欢迎提交 Issue 或 Pull Request。提交前请尽量：

1. 保持「零构建、零外部运行时依赖」的原则，前端第三方库统一放入 `tripo-mobile/vendor/`。
2. 遵循仓库根目录 `.editorconfig` 的格式约定（UTF-8、LF、2 空格缩进；PHP 为 4 空格）。
3. 修改代理相关代码时同步更新 `server.js` 与 `proxy.php`，并确认未放宽域名白名单。
4. 调整缓存策略或预缓存列表时同步更新 `tripo-mobile/sw.js` 中的 `CACHE_VERSION`，避免旧缓存长期残留。
5. 在真实手机浏览器中验证触摸交互与导出流程，并确认控制台无报错。

## 免责声明

本项目为第三方辅助工具，与 Tripo3D 官方无隶属或合作关系。工具只读取公开分享页已下发给浏览器的数据，不绕过登录或权限校验；请仅处理你有权使用的模型，并遵守 Tripo3D 的服务条款。

## 许可

本仓库目前**未声明开源许可证**（`package.json` 中标记为 `UNLICENSED`），默认保留所有权利。如需开放授权，请由仓库所有者补充 `LICENSE` 文件。
