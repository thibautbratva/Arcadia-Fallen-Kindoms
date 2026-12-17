<?php
// Faux Discord pour les TESTS de connexion OAuth (php -S 127.0.0.1:8098 faux_discord.php).
// « bon-code » donne un jeton ; le jeton donne l'utilisateur 500000000000000077.
header('Content-Type: application/json');
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path === '/oauth2/token' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $ok = ($_POST['code'] ?? '') === 'bon-code' && ($_POST['client_secret'] ?? '') === 'secret-oauth-de-test'
        && ($_POST['grant_type'] ?? '') === 'authorization_code' && str_ends_with($_POST['redirect_uri'] ?? '', '/minecraft/auth/callback.php');
    if (!$ok) { http_response_code(400); exit('{"error":"invalid_grant"}'); }
    exit('{"access_token":"jeton-faux-discord","token_type":"Bearer","expires_in":604800,"scope":"identify"}');
}
if ($path === '/users/@me') {
    if (($_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'Bearer jeton-faux-discord') { http_response_code(401); exit('{}'); }
    exit('{"id":"500000000000000077","username":"oauthtest","global_name":"Joueur <OAuth>","avatar":"0123456789abcdef0123456789abcdef"}');
}
http_response_code(404);
echo '{}';
