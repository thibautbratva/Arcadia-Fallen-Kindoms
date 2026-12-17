<?php
// Routeur du serveur PHP de TEST (php -S). Seul /minecraft/ est servi : les autres boutiques
// chargeraient les vrais secrets. L'en-tête X-Test-Login ouvre une session joueur (tests uniquement).
// Garde-fou : sans la variable ARCADIA_MC_TEST_SECRETS, le site chargerait les vrais secrets.
if (!is_file((string)getenv('ARCADIA_MC_TEST_SECRETS'))) {
    http_response_code(500);
    exit("Serveur de test lancé sans ARCADIA_MC_TEST_SECRETS : arrêtez-le et relancez-le avec cette variable.\n");
}
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
// Logo commun du site (image statique)
if (preg_match('#^/General/Img/[A-Za-z0-9_.-]+\.(png|jpg|webp)$#', $path)) return false;
if (!str_starts_with($path, '/minecraft/') || str_contains($path, '..')) { http_response_code(403); exit('interdit en test'); }
if (preg_match('#^/minecraft/(lib|sql)/#', $path)) { http_response_code(403); exit; }
if (preg_match('#^/minecraft/api/orch/([a-z-]+)/?$#', $path, $m)) { $_GET['action'] = $m[1]; require 'C:/Users/admin/Desktop/boutiquenews/minecraft/api/orch.php'; exit; }
// ?__test_login=ID : même chose pour un navigateur sans en-têtes personnalisés (captures d'écran).
if (isset($_GET['__test_login'])) $_SERVER['HTTP_X_TEST_LOGIN'] = (string)(int)$_GET['__test_login'];
if (isset($_SERVER['HTTP_X_TEST_LOGIN'])) {
    require_once 'C:/Users/admin/Desktop/boutiquenews/minecraft/config.php';
    ini_set('session.cookie_secure', '0');
    mc_session();
    $_SESSION['mc_account_id'] = (int)$_SERVER['HTTP_X_TEST_LOGIN'];
}
// X-Test-Admin : simule la connexion Steam admin + panneau général (tests uniquement).
if (isset($_SERVER['HTTP_X_TEST_ADMIN'])) {
    require_once 'C:/Users/admin/Desktop/boutiquenews/minecraft/config.php';
    ini_set('session.cookie_secure', '0');
    mc_session();
    $_SESSION['steamid'] = $_SERVER['HTTP_X_TEST_ADMIN'] === 'panneau-seul' ? '76561190000000000' : MC_ADMIN_STEAM_IDS[0];
    $_SESSION['arcadia_admin'] = true;
    $_SESSION['admin_last_active'] = time();
}
return false;
