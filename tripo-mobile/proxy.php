<?php
/**
 * Tripo Mobile —— 单文件 PHP 代理（放到任意 PHP 空间即可）
 *
 * 部署：把本文件上传到你的站点，例如 https://your-domain.com/t/proxy.php
 * 然后在手机页面「设置 → 代理地址」里填：
 *     https://your-domain.com/t/proxy.php?action=
 * （填相对路径 ./proxy.php?action= 也可以，如果和 H5 同目录）
 *
 * 约定：
 *   GET {base}health              -> {"ok":true,"proxy":true}
 *   GET {base}detail?id=<UUID>    -> 官方详情 JSON
 *   GET {base}glb?url=<CDN直链>   -> 原样转发 GLB 二进制
 *
 * 安全：detail 只接受 UUID 并自行拼接官方固定地址；glb 只放行 Tripo3D 域名；
 *       仅支持 GET / HEAD / OPTIONS，且不跟随上游重定向。
 */

declare(strict_types=1);

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, HEAD, OPTIONS');
header('Access-Control-Allow-Headers: *');
header('Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');

const DETAIL_API = 'https://api-cn.tripo3d.com/v2/studio/project/detail/v3/';
const ALLOWED_HOSTS = ['tripo3d.com', 'tripo3d.ai', 'tripo3d.cn'];

function out_json($data, int $code = 200): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function out_fail(string $msg, int $code = 400): void {
    out_json(['ok' => false, 'error' => $msg], $code);
}
function host_allowed(string $host): bool {
    $host = strtolower($host);
    foreach (ALLOWED_HOSTS as $d) {
        if ($host === $d || substr($host, -strlen($d) - 1) === '.' . $d) return true;
    }
    return false;
}
function http_get(string $url, int $timeout = 30, bool $binary = false): array {
    $ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_CONNECTTIMEOUT => 12,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_USERAGENT      => $ua,
            CURLOPT_HTTPHEADER     => [
                'Accept: ' . ($binary ? '*/*' : 'application/json'),
                'Referer: https://studio.tripo3d.com/',
            ],
        ]);
        $body = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err  = curl_error($ch);
        curl_close($ch);
        if ($body === false) return [0, '', $err];
        return [$code, $body, ''];
    }
    $ctx = stream_context_create([
        'http' => [
            'method'  => 'GET',
            'timeout' => $timeout,
            'header'  => "User-Agent: {$ua}\r\nAccept: */*\r\nReferer: https://studio.tripo3d.com/\r\n",
            'follow_location' => 0,
        ],
        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
    ]);
    $body = @file_get_contents($url, false, $ctx);
    $code = 0;
    if (isset($http_response_header[0]) && preg_match('/ (\d{3}) /', $http_response_header[0], $m)) {
        $code = (int) $m[1];
    }
    if ($body === false) return [$code ?: 0, '', '请求失败（请检查服务器 allow_url_fopen / 网络出站）'];
    return [$code ?: 200, $body, ''];
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if (!in_array($method, ['GET', 'HEAD'], true)) {
    header('Allow: GET, HEAD, OPTIONS');
    out_fail('仅支持 GET / HEAD 请求', 405);
}

$action = isset($_GET['action']) ? (string) $_GET['action'] : '';

switch ($action) {
    case 'health':
        out_json(['ok' => true, 'proxy' => true, 'runtime' => 'php']);

    case 'detail':
        $id = isset($_GET['id']) ? (string) $_GET['id'] : '';
        if (!preg_match('/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/', $id)) {
            out_fail('模型 ID 不合法');
        }
        [$code, $body, $err] = http_get(DETAIL_API . $id, 25);
        if ($code !== 200) out_fail('上游返回 HTTP ' . $code . ($err ? '：' . $err : ''), 502);
        $data = json_decode($body, true);
        if (!is_array($data) || empty($data['data']['model_url'])) {
            out_fail('该模型未公开、链接失效或需要登录', 404);
        }
        http_response_code(200);
        header('Content-Type: application/json; charset=utf-8');
        echo $body;
        exit;

    case 'glb':
        $raw = isset($_GET['url']) ? (string) $_GET['url'] : '';
        $parts = parse_url($raw);
        if (!$parts || !in_array(strtolower($parts['scheme'] ?? ''), ['http', 'https'], true)) {
            out_fail('url 参数不合法');
        }
        if (!host_allowed($parts['host'] ?? '')) out_fail('目标域名不在白名单', 403);
        [$code, $body, $err] = http_get($raw, 120, true);
        if ($code !== 200) out_fail('CDN 返回 HTTP ' . $code . ($err ? '：' . $err : ''), 502);
        http_response_code(200);
        header('Content-Type: model/gltf-binary');
        header('Content-Length: ' . strlen($body));
        header('Content-Disposition: attachment; filename="model.glb"');
        echo $body;
        exit;

    default:
        out_fail('未知 action', 404);
}
