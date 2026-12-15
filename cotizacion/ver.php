<?php
// Cotizaciones de Claudio servidas con dirección de Polair (2026-12-15).
// calculadora.polair.com.ar/cotizacion/<código>/<archivo>.pdf llega acá por el .htaccess
// (~/calcu-config/calcu.htaccess) y se trae el PDF del servidor del bot. El código lo arma el bot
// y no se puede adivinar; acá solo se valida el formato.
$c = $_GET['c'] ?? '';
$f = $_GET['f'] ?? '';
// r = conversación firmada por el bot: sirve para avisar en Chatwoot quién abrió la cotización.
$r = $_GET['r'] ?? '';
if (!preg_match('/^\d{1,9}\.[a-f0-9]{8}$/', $r)) $r = '';
if (!preg_match('/^[a-f0-9]{20}$/', $c) || !preg_match('/^[A-Za-z0-9._-]{1,80}\.pdf$/', $f)) {
  http_response_code(404);
  exit('No encontrado');
}
$origen = 'https://178-104-6-115.nip.io/cotizacion/' . $c . '/' . rawurlencode($f) . ($r !== '' ? '?r=' . $r : '');
$ch = curl_init($origen);
curl_setopt_array($ch, [
  CURLOPT_HTTPHEADER => ['X-Visitante-UA: ' . substr(preg_replace('/[\r\n]/', ' ', $_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 300)],
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_CONNECTTIMEOUT => 10,
  CURLOPT_TIMEOUT => 40,
  CURLOPT_FOLLOWLOCATION => false,
]);
$pdf = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$tipo = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
curl_close($ch);
if ($pdf === false || $code !== 200 || stripos($tipo, 'pdf') === false) {
  http_response_code($code === 404 ? 404 : 502);
  exit('La cotización no está disponible en este momento. Pedila de nuevo por WhatsApp al +54 9 341 242-6568.');
}
header('Content-Type: application/pdf');
header('Content-Disposition: inline; filename="' . $f . '"');
header('Content-Length: ' . strlen($pdf));
header('Cache-Control: private, max-age=600');
header('X-Robots-Tag: noindex');
echo $pdf;
