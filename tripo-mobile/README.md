# Tripo 随手看 · 手机端一键 3D 工具

在手机上粘贴一个 Tripo3D 分享链接 → **在线 3D 预览** → **导出 GLB / 截图 / 系统分享**。
移动优先设计，支持添加到主屏幕（PWA），触摸手势旋转缩放，模型全程在浏览器内处理，不上传任何文件。

---

## 手机上使用

1. 用下面任意一种方式把页面跑起来，手机浏览器打开网址。
2. 在顶部输入框「粘贴」分享链接 → 点「解析」。
3. 模型出现后：单指旋转、双指缩放/平移。
4. 底部「导出」里选：通用标准 GLB / 轻量 GLB / 保存预览图 / 系统分享 / 复制直链。

> 打开后默认加载一个内置示例模型，点「① 试试示例模型」可随时回到它。
> 也支持从其他 App 直接跳进来：`…/index.html?url=<分享链接>`，可以存成桌面快捷方式。

---

## 三种运行方式

### ① Node 服务（功能完整，推荐本地/服务器）

```bash
cd tripo-mobile
node server.js                 # 默认 8788 端口，监听 0.0.0.0
PORT=9000 node server.js       # 改端口
```
手机与电脑同一 Wi-Fi 时，访问 `http://<电脑局域网IP>:8788/`。

### ② PHP 单文件（最贴合你自己的 PHP 空间）

只上传 **`proxy.php`** 到任意支持 PHP 的站点（不需要和 H5 同目录），然后在页面「设置 → 代理地址」里填：

```
https://你的域名/路径/proxy.php?action=
```

H5 本身（`index.html` / `app.js` / `app.css` / `vendor/` / `demo.glb`）可以放在任意静态托管上，包括你自己的平台。
两者分开也能用，因为代理接口带了 `Access-Control-Allow-Origin: *`。

### ③ 纯静态（零后端，功能受限）

把整个文件夹丢到静态托管即可。此时内置示例、GLB 直链、预览、导出、历史全部可用；
「粘贴分享链接自动解析」会依次尝试直连和 3 个公共跨域代理，速度慢且依赖第三方，不保证成功。

**为什么需要代理**：Tripo3D 详情接口 `api-cn.tripo3d.com` 没有开放 CORS，浏览器不能跨域直连。
代理只转发**几 KB 的 JSON**；模型 GLB 由 CDN（`access-control-allow-origin: *`）直接发到手机，不经过代理，也不占用服务器带宽。

---

## 代理接口约定

前端「设置」里的地址叫 `base`，两种风格自动识别：

| 风格 | base 填什么 | 详情请求 |
| --- | --- | --- |
| Node `server.js` | 留空或 `/api/` | `/api/detail?id=<UUID>` |
| PHP `proxy.php` | `https://域名/proxy.php?action=` | `proxy.php?action=detail&id=<UUID>` |

三个接口：
- `{base}health` → `{"ok":true,"proxy":true}`
- `{base}detail?id=<UUID>` → 官方详情 JSON（原样透传）
- `{base}glb?url=<CDN直链>` → 转发 GLB 二进制（CDN 直连失败时兜底）

安全：`detail` 只接受 36 位 UUID 并自行拼接官方固定地址；`glb` 只放行 Tripo3D 域名白名单，杜绝 SSRF。

---

## 功能对照

| 功能 | 说明 |
| --- | --- |
| 一键解析 | 支持完整分享链接、裸模型 ID、甚至一整段文字里带链接；也支持直接粘 `.glb` 直链 |
| 在线预览 | Three.js + MeshoptDecoder，自动旋转 / 线框 / 地面网格 / 曝光 / 三套背景 / 重置视角 |
| 通用标准 GLB | 用 `GLTFExporter` **在浏览器内**解码 meshopt + 还原交错缓冲中的量化法线，产出真正零扩展 GLB，Blender 等可直接打开（约 54 MB，实测 15 秒左右） |
| 轻量 GLB | 直接从 CDN 取原始 13 MB 压缩版，最快 |
| 保存预览图 | 当前画面 PNG |
| 系统分享 | Web Share API，可把生成的文件发给微信/文件 App；不支持时自动降级下载 |
| 复制 | 模型直链 / 原始分享链接 |
| 历史记录 | localStorage 保存最近 12 条，点一下重新加载 |
| 代理设置 | 自定义代理地址、一键测试通道、自动公共代理兜底 |
| PWA | 可「添加到主屏幕」，全屏运行，带图标 |

---

## 文件清单

```
tripo-mobile/
├── index.html / app.css / app.js   # 手机端页面与全部逻辑
├── server.js                       # 零依赖 Node 服务（静态 + 代理）
├── proxy.php                       # 单文件 PHP 代理（放自己空间）
├── package.json / manifest.webmanifest / icon-*.png   # 启动 & PWA
├── demo.glb                        # 内置示例模型（13 MB，离线可看）
├── vendor/                         # Three.js r160 及所需模块，全部内置、无需联网
└── README.md
```

Node 服务满足 `PORT` 环境变量 + 绑定 `0.0.0.0`，可直接交给发布脚本上线。

---

## 提醒

- CDN 直链带 `auth_key` 签名且会过期；历史里的旧直链失效时，重新粘贴分享链接解析一次即可。
- 转换 55 MB 标准 GLB 属于内存密集操作，低端机型可能较慢；若失败请改用「轻量 GLB」或桌面版工具。
- iOS 上若点击下载没反应，用「系统分享」保存，或长按新打开的文件页面选择存储。
- 工具只读取公开分享页已下发给浏览器的数据，不绕过登录或权限校验；请只处理你有权使用的模型。
