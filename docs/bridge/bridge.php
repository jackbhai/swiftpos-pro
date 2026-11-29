<?php
/**
 * SwiftPOS Pro — REST bridge (PHP + PDO).
 * MySQL / PostgreSQL / SQLite — jo DB ho, DSN badal do.
 *
 * Chalana:
 *   BRIDGE_TOKEN=mera-secret php -S 0.0.0.0:8787 bridge.php
 * Ya apne Apache/Nginx par rakho aur env set karo:
 *   BRIDGE_DSN  (default: sqlite:./swiftpos.db)
 *   BRIDGE_USER / BRIDGE_PASS  (MySQL/Postgres ke liye)
 *   BRIDGE_TOKEN (zaroori — bina token ke koi data nahi milega)
 *
 * Endpoints: GET /ping · POST /:table · GET /:table?since=<ms>
 * Poora spec: docs/DATABASE.md
 */
$token = getenv('BRIDGE_TOKEN') ?: '';
$dsn   = getenv('BRIDGE_DSN') ?: 'sqlite:' . __DIR__ . '/swiftpos.db';

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Authorization, Content-Type');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Content-Type: application/json');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
if (!$token || $auth !== 'Bearer ' . $token) {
  http_response_code(401); echo json_encode(['error' => 'unauthorized']); exit;
}

$pdo = new PDO($dsn, getenv('BRIDGE_USER') ?: null, getenv('BRIDGE_PASS') ?: null, [
  PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
]);
$pdo->exec("CREATE TABLE IF NOT EXISTS swiftpos_sync (
  id TEXT PRIMARY KEY, table_name TEXT NOT NULL, row_id TEXT NOT NULL,
  data TEXT NOT NULL, updated_at BIGINT NOT NULL DEFAULT 0,
  device_id TEXT, deleted INTEGER DEFAULT 0
)");

$path = trim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/');
$parts = array_values(array_filter(explode('/', $path)));
$table = end($parts) ?: '';

if ($table === 'ping') { echo json_encode(['ok' => true]); exit; }
if (!preg_match('/^[A-Za-z0-9_]+$/', $table)) {
  http_response_code(400); echo json_encode(['error' => 'bad table']); exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $body = json_decode(file_get_contents('php://input'), true) ?: [];
  $rows = $body['rows'] ?? [];
  $device = $body['device'] ?? '';
  $stmt = $pdo->prepare("INSERT INTO swiftpos_sync (id, table_name, row_id, data, updated_at, device_id, deleted)
    VALUES (:id, :t, :rid, :data, :u, :dev, :del)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at,
      device_id = excluded.device_id, deleted = excluded.deleted");
  // MySQL ke liye: ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at) istemal karo.
  $n = 0;
  foreach ($rows as $row) {
    if (!isset($row['id'])) continue;
    $stmt->execute([
      ':id' => $table . ':' . $row['id'], ':t' => $table, ':rid' => (string)$row['id'],
      ':data' => json_encode($row), ':u' => $row['updatedAt'] ?? $row['ts'] ?? (int)(microtime(true) * 1000),
      ':dev' => $device, ':del' => !empty($row['_deleted']) ? 1 : 0,
    ]);
    $n++;
  }
  echo json_encode(['ok' => true, 'count' => $n]); exit;
}

// Pagination contract: { rows, cursor, hasMore } — cursor = aakhri row ka
// updated_at; client hasMore jab tak true hai, cursor se aage pull karta
// rahta hai. Ek pull me 500 se zyada rows kabhi mat do.
$since = (int)($_GET['since'] ?? 0);
$stmt = $pdo->prepare("SELECT data, updated_at FROM swiftpos_sync WHERE table_name = :t AND updated_at > :s ORDER BY updated_at ASC LIMIT 501");
$stmt->execute([':t' => $table, ':s' => $since]);
$fetched = $stmt->fetchAll(PDO::FETCH_ASSOC);
$hasMore = count($fetched) > 500;
if ($hasMore) array_pop($fetched); // 501vi row sirf hasMore jaanchne ke liye thi
$out = [];
$cursor = $since;
foreach ($fetched as $r) { $out[] = json_decode($r['data'], true); $cursor = (int)$r['updated_at']; }
echo json_encode(['rows' => $out, 'cursor' => $cursor, 'hasMore' => $hasMore]);
