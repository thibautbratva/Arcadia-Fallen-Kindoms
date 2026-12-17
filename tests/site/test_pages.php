<?php
// Tests HTTP des pages du site : vitrine, connexion Discord (faux Discord sur 127.0.0.1:8098),
// espace joueur, pages publiques, administration (accès, CSRF, actions).
require __DIR__ . '/bootstrap.php';
reset_db();
maps_de_test();
const BASE = 'http://127.0.0.1:8099/minecraft';

function page(string $method, string $path, array $headers = [], ?array $form = null): array {
    $ch = curl_init(str_starts_with($path, 'http') ? $path : BASE . $path);
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HEADER => true,
                            CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => 20, CURLOPT_FOLLOWLOCATION => false]);
    if ($form !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($form));
    $resp = (string)curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $hs = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    curl_close($ch);
    $head = substr($resp, 0, $hs);
    preg_match('/Set-Cookie:\s*PHPSESSID=([^;]+)/i', $head, $m);
    preg_match('/^Location:\s*(\S+)/mi', $head, $l);
    return ['code' => $code, 'body' => substr($resp, $hs), 'cookie' => $m[1] ?? null, 'location' => $l[1] ?? null];
}
// Relit les réglages en base (le serveur de test les a modifiés dans un autre processus).
function cfg(string $k): string { mc_cfg_cache(true); return mc_cfg($k); }
function cfgi(string $k): int { return (int)cfg($k); }
function contient(array $r, string $txt, string $label): void { ok(str_contains($r['body'], $txt), $label); }
function csrf_admin(string $html): string { preg_match('/name="csrf" value="([a-f0-9]+)"/', $html, $m); return $m[1] ?? ''; }

// Données : 3 joueurs, une partie terminée, une partie en cours.
$a = compte('600000000000000001', 'Alpha');
$b = compte('600000000000000002', 'Bravo');
$c = compte('600000000000000003', 'Charlie <b>');
$db = mc_db();
$db->prepare("UPDATE arcadia_mc_account SET mc_name='Charlie<b>' WHERE id=?")->execute([$c['id']]); // test d'échappement HTML
$opts = json_encode(['teams' => 2, 'team_size' => 2, 'day_minutes' => 20, 'pvp_day' => 2, 'nether_day' => 3, 'assault_day' => 4, 'end_day' => 6, 'max_minutes' => 120, 'rules' => MC_RULES_DEFAULT]);
$db->prepare("INSERT INTO arcadia_mc_game (code, host_account_id, version, mc_version, paid, map_id, options, statut, play_seconds, winner_team, mvp_account_id, end_reason, started_at, ended_at)
              VALUES ('FINI23', ?, '1.8.9', '1.8.9', 0, 'lisiere-189', ?, 'fin', 5400, 'rouge', ?, 'victoire', NOW() - INTERVAL 2 HOUR, NOW())")->execute([$a['id'], $opts, $a['id']]);
$gFini = (int)$db->lastInsertId();
foreach ([[$a, 'rouge', 7, 1, 1, 1], [$b, 'rouge', 2, 3, 0, 1], [$c, 'bleu', 4, 5, 0, 0]] as [$p, $t, $k, $d, $cap, $won]) {
    $db->prepare("INSERT INTO arcadia_mc_game_player (game_id, account_id, mc_uuid, team, is_host, kills, deaths, final_capture, won, play_seconds) VALUES (?,?,?,?,?,?,?,?,?,5400)")
       ->execute([$gFini, $p['id'], $p['mc_uuid'], $t, $p['id'] === $a['id'] ? 1 : 0, $k, $d, $cap, $won]);
}
$db->prepare("INSERT INTO arcadia_mc_game (code, host_account_id, version, mc_version, paid, map_id, options, statut) VALUES ('ENCOURS', ?, '1.8.9', '1.8.9', 0, 'lisiere-189', ?, 'en_jeu')")->execute([$b['id'], $opts]);

section('Vitrine et pages publiques');
$r = page('GET', '/');
eq(200, $r['code'], 'accueil : 200');
contient($r, 'Non affilié à Mojang ni à Microsoft', 'mention « Non affilié à Mojang ni à Microsoft »');
contient($r, 'play.arcadialife.shop', 'adresse du serveur affichée');
contient($r, '10,00 €', 'prix affiché depuis les réglages');
contient($r, 'Se connecter avec Discord', 'bouton de connexion Discord');
mc_cfg_set('mc_maintenance', '1');
contient(page('GET', '/'), 'maintenance', 'bandeau de maintenance');
mc_cfg_set('mc_maintenance', '0');

$r = page('GET', '/classement.php');
eq(200, $r['code'], 'classement : 200');
ok(strpos($r['body'], 'Alpha') < strpos($r['body'], 'Bravo'), 'classement : Alpha (vainqueur, MVP) devant Bravo');
contient($r, 'Charlie&lt;b&gt;', 'pseudo échappé dans le classement (pas d\'injection HTML)');
eq(200, page('GET', '/classement.php?periode=mois&version=1.8.9')['code'], 'classement filtré mois + version');
contient(page('GET', '/classement.php?version=1.7.10'), 'Aucune partie terminée', 'classement vide pour une version sans partie');
eq(200, page('GET', '/classement.php?version[]=x')['code'], 'paramètre version malformé : pas d\'erreur');

$r = page('GET', '/profil.php?id=' . $a['id']);
eq(200, $r['code'], 'profil public : 200');
contient($r, 'FINI23', 'profil : partie terminée listée');
ok(!str_contains($r['body'], '600000000000000001'), 'profil : identifiant Discord jamais affiché');
eq(404, page('GET', '/profil.php?id=999999')['code'], 'profil inconnu : 404');
eq(404, page('GET', '/profil.php?id=abc')['code'], 'profil id invalide : 404');

$r = page('GET', '/partie.php?code=FINI23');
eq(200, $r['code'], 'résultat de partie : 200');
contient($r, 'MVP : Alpha', 'résultat : MVP affiché');
contient($r, 'Rouge', 'résultat : équipe gagnante');
eq(404, page('GET', '/partie.php?code=ENCOURS')['code'], 'partie en cours : code jamais exposé (404)');
eq(404, page('GET', '/partie.php?code=%27%20OR%201=1')['code'], 'code malformé : 404');

foreach (['cgv.html' => 'Conditions générales de vente', 'privacy.html' => 'Politique de confidentialité', 'mentionlegal.html' => 'Mentions légales'] as $f => $t) {
    $r = page('GET', '/Visuel/' . $f);
    ok($r['code'] === 200 && str_contains($r['body'], $t) && str_contains($r['body'], 'Non affilié à Mojang ni à Microsoft'), "page légale $f");
}
eq('', trim(page('GET', '/partials.php')['body']), 'partials.php seul ne produit rien (et .htaccess le bloque en ligne)');

section('Connexion Discord (OAuth)');
$r = page('GET', '/auth/connexion.php');
eq(302, $r['code'], 'connexion : redirection');
ok(str_starts_with((string)$r['location'], 'https://discord.com/oauth2/authorize?'), 'redirection vers Discord');
parse_str((string)parse_url((string)$r['location'], PHP_URL_QUERY), $q);
eq('identify', $q['scope'] ?? null, 'seule la permission « identify » est demandée');
eq('http://127.0.0.1:8099/minecraft/auth/callback.php', $q['redirect_uri'] ?? null, 'adresse de retour correcte');
ok(strlen($q['state'] ?? '') === 32, 'paramètre state anti-CSRF présent');
$ck = 'Cookie: PHPSESSID=' . $r['cookie'];
eq(400, page('GET', '/auth/callback.php?state=mauvais&code=bon-code', [$ck])['code'], 'state falsifié : refusé');
// le state est à usage unique : on recommence le flux
$r = page('GET', '/auth/connexion.php', [$ck]);
parse_str((string)parse_url((string)$r['location'], PHP_URL_QUERY), $q);
$r2 = page('GET', '/auth/callback.php?state=' . $q['state'] . '&code=mauvais-code', [$ck]);
eq(502, $r2['code'], 'code refusé par Discord : erreur claire');
$r = page('GET', '/auth/connexion.php', [$ck]);
parse_str((string)parse_url((string)$r['location'], PHP_URL_QUERY), $q);
$r2 = page('GET', '/auth/callback.php?state=' . $q['state'] . '&code=bon-code', [$ck]);
eq(302, $r2['code'], 'bon code : connexion réussie');
ok(str_ends_with((string)$r2['location'], '/minecraft/espace.php'), 'redirection vers l\'espace joueur');
ok($r2['cookie'] && $r2['cookie'] !== $r['cookie'], 'nouvel identifiant de session après connexion (anti fixation)');
$nouveau = mc_account_by_discord('500000000000000077');
ok($nouveau !== null, 'compte créé à la connexion');
eq('Joueur <OAuth>', $nouveau['discord_name'] ?? null, 'nom d\'affichage Discord enregistré');
$ckJ = 'Cookie: PHPSESSID=' . $r2['cookie'];
eq(400, page('GET', '/auth/callback.php?state=' . $q['state'] . '&code=bon-code', [$ckJ])['code'], 'rejouer le même retour Discord : refusé');
$r = page('GET', '/espace.php', [$ckJ]);
contient($r, 'Mes tickets', 'espace joueur accessible après connexion');
contient($r, 'Joueur &lt;OAuth&gt;', 'nom affiché échappé dans la barre');
// déconnexion : POST + CSRF obligatoire
preg_match('/name="csrf" value="([a-f0-9]+)"/', $r['body'], $m);
page('GET', '/auth/deconnexion.php', [$ckJ]);
contient(page('GET', '/espace.php', [$ckJ]), 'Mes tickets', 'déconnexion par simple lien (GET) ignorée');
page('POST', '/auth/deconnexion.php', [$ckJ], ['csrf' => 'faux']);
contient(page('GET', '/espace.php', [$ckJ]), 'Mes tickets', 'déconnexion avec mauvais jeton ignorée');
$r = page('POST', '/auth/deconnexion.php', [$ckJ], ['csrf' => $m[1] ?? '']);
$ckJ2 = 'Cookie: PHPSESSID=' . ($r['cookie'] ?? '');
contient(page('GET', '/espace.php', [$ckJ2]), 'Se connecter avec Discord', 'déconnexion avec le bon jeton');

section('Espace joueur');
$r = page('GET', '/espace.php');
contient($r, 'Se connecter avec Discord', 'non connecté : invitation à se connecter');
ok(!str_contains($r['body'], 'Mes tickets'), 'non connecté : rien de privé affiché');
$r = page('GET', '/espace.php', ['X-Test-Login: ' . $a['id']]);
contient($r, 'Mes tickets', 'connecté : espace complet');
contient($r, 'Je demande l\'accès immédiat', 'case de renonciation à la rétractation présente');
ok(!preg_match('/id="(cgv|retract)"[^>]*checked/', $r['body']), 'cases CGV et rétractation non précochées');
mc_account_set_ban((int)$c['id'], true, 'triche', 'test', 'site');
contient(page('GET', '/espace.php', ['X-Test-Login: ' . $c['id']]), 'Compte suspendu', 'compte banni : message de suspension');
mc_account_set_ban((int)$c['id'], false, '', 'test', 'site');

section('Administration');
$r = page('GET', '/admin.php');
eq(403, $r['code'], 'sans connexion : 403');
eq(403, page('GET', '/admin.php', ['X-Test-Admin: panneau-seul'])['code'], 'panneau ouvert mais Steam non admin : 403');
$r = page('GET', '/admin.php', ['X-Test-Admin: 1']);
eq(200, $r['code'], 'admin Steam + panneau : 200');
contient($r, 'mode test', 'avertissement Stripe en mode test');
contient($r, 'ENCOURS', 'partie en cours listée');
$ckA = 'Cookie: PHPSESSID=' . $r['cookie'];
$csrf = csrf_admin($r['body']);
ok(strlen($csrf) === 48, 'jeton CSRF admin présent');

$r = page('POST', '/admin.php', [$ckA], ['csrf' => 'faux', 'do' => 'offrir', 'account_id' => $b['id'], 'n' => 5, 'motif' => 'x']);
eq(302, $r['code'], 'POST avec mauvais CSRF : redirigé');
eq(0, (int)mc_account_by_id((int)$b['id'])['tickets'], 'mauvais CSRF : aucun ticket offert');
page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'offrir', 'account_id' => $b['id'], 'n' => 2, 'motif' => 'Tournoi de Noël']);
eq(2, (int)mc_account_by_id((int)$b['id'])['tickets'], 'offrir 2 tickets avec motif');
page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'offrir', 'account_id' => $b['id'], 'n' => 2, 'motif' => '']);
eq(2, (int)mc_account_by_id((int)$b['id'])['tickets'], 'offrir sans motif : refusé');
page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'retirer', 'account_id' => $b['id'], 'n' => 1, 'motif' => 'erreur']);
eq(1, (int)mc_account_by_id((int)$b['id'])['tickets'], 'retirer 1 ticket');
contient(page('GET', '/admin.php?q=Bravo', [$ckA]), 'Tournoi', 'recherche joueur + message flash')
    ;
page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'ban', 'account_id' => $c['id'], 'motif' => 'triche']);
eq(1, (int)mc_account_by_id((int)$c['id'])['banned'], 'bannir avec motif');
page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'deban', 'account_id' => $c['id']]);
eq(0, (int)mc_account_by_id((int)$c['id'])['banned'], 'débannir');

page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'code', 'code' => 'noel-2026', 'type' => 'tickets', 'tickets' => 1, 'max_uses' => 50, 'max_per_account' => 1, 'actif' => '1']);
eq('1', (string)q1("SELECT actif FROM arcadia_mc_code WHERE code='NOEL-2026'"), 'création d\'un code promo (mis en majuscules)');
$idCode = (int)q1("SELECT id FROM arcadia_mc_code WHERE code='NOEL-2026'");
page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'code_actif', 'id' => $idCode, 'actif' => '']);
eq('0', (string)q1("SELECT actif FROM arcadia_mc_code WHERE id=?", [$idCode]), 'désactivation du code');
page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'code', 'code' => '', 'type' => 'reduction', 'rate' => 20, 'max_uses' => 0, 'max_per_account' => 1, 'actif' => '1']);
ok((int)q1("SELECT COUNT(*) FROM arcadia_mc_code WHERE code LIKE 'FKR-%' AND rate=20") === 1, 'code de réduction généré automatiquement');

page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'map', 'id' => 'canyon-189', 'actif' => '1', 'gratuite' => '1']);
eq('1', (string)q1("SELECT gratuite FROM arcadia_mc_map WHERE id='canyon-189'"), 'map passée en gratuite');

$reg = ['csrf' => $csrf, 'do' => 'reglages', 'prix' => '8,50', 'slots' => 1, 'pack_tickets' => 3, 'pack_prix' => '22', 'duree_g' => 120, 'duree_p' => 360,
        'joueurs_g' => 8, 'joueurs_p' => 16, 'cooldown' => 30, 'retention' => 30, 'adresse' => 'play.arcadialife.shop', 'invite' => 'https://discord.gg/arcadia',
        'webhook' => '', 'achats' => '1', 'packs' => '1'];
page('POST', '/admin.php', [$ckA], $reg);
eq(850, cfgi('mc_prix_cents'), 'réglage prix 8,50 € enregistré en centimes');
eq(1, cfgi('mc_slots_gratuits'), 'réglage slots gratuits');
eq('1', cfg('mc_packs_actifs'), 'pack activé');
page('POST', '/admin.php', [$ckA], array_merge($reg, ['slots' => 5]));
eq(1, cfgi('mc_slots_gratuits'), 'slots gratuits hors limites : refusé');
page('POST', '/admin.php', [$ckA], array_merge($reg, ['pack_prix' => '40']));
eq(2200, cfgi('mc_pack_prix_cents'), 'pack plus cher que les tickets à l\'unité : refusé');
page('POST', '/admin.php', [$ckA], array_merge($reg, ['invite' => 'https://evil.example/x']));
eq('https://discord.gg/arcadia', cfg('mc_discord_invite'), 'invitation Discord hors discord.gg : refusée');
page('POST', '/admin.php', [$ckA], array_merge($reg, ['webhook' => 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_-0123']));
ok(str_starts_with(cfg('mc_discord_webhook'), 'https://discord.com/api/webhooks/'), 'webhook staff enregistré');
$r = page('GET', '/admin.php', [$ckA]);
ok(!str_contains($r['body'], 'abcdefghijklmnopqrstuvwxyz_-0123'), 'webhook jamais réaffiché dans la page');
mc_cfg_set('mc_discord_webhook', ''); // pas d'envoi réel pendant la suite des tests
page('POST', '/admin.php', [$ckA], ['csrf' => $csrf, 'do' => 'stop', 'code' => 'ENCOURS', 'raison' => 'test']);
eq(1, (int)q1("SELECT COUNT(*) FROM arcadia_mc_action WHERE kind='arreter'"), 'arrêt forcé transmis à la machine de jeu');
ok((int)q1("SELECT COUNT(*) FROM arcadia_mc_staff_log WHERE source='site'") >= 6, 'actions du staff journalisées');
contient(page('GET', '/', ['X-Test-Admin: 1']), 'Administration', 'lien Administration visible pour l\'admin');
ok(!str_contains(page('GET', '/')['body'], '/minecraft/admin.php'), 'lien Administration caché aux visiteurs');

fin();
