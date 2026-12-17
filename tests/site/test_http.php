<?php
// Tests HTTP des API du site (serveur PHP local lancé par lancer_tests.ps1 sur 127.0.0.1:8099).
require __DIR__ . '/bootstrap.php';
reset_db();
maps_de_test();
const BASE = 'http://127.0.0.1:8099/minecraft';

function http(string $method, string $path, ?array $json = null, array $headers = [], ?string $raw = null): array {
    $ch = curl_init(BASE . $path);
    $h = $headers;
    if ($json !== null || $raw !== null) $h[] = 'Content-Type: application/json';
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HEADER => true, CURLOPT_HTTPHEADER => $h, CURLOPT_TIMEOUT => 20]);
    if ($json !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($json));
    if ($raw !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $raw);
    $resp = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $hs = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    curl_close($ch);
    $head = substr((string)$resp, 0, $hs);
    $body = substr((string)$resp, $hs);
    preg_match('/Set-Cookie:\s*PHPSESSID=([^;]+)/i', $head, $m);
    return ['code' => $code, 'json' => json_decode($body, true), 'body' => $body, 'cookie' => $m[1] ?? null];
}

// Jetons machine de test : seule l'empreinte va en base.
$jetonOrch = 'orch_' . bin2hex(random_bytes(20));
$jetonBot  = 'bot_' . bin2hex(random_bytes(20));
mc_db()->prepare("INSERT INTO arcadia_mc_server (nom, role, token_hash) VALUES ('test orch','orchestrateur',?), ('test bot','bot',?)")
    ->execute([hash('sha256', $jetonOrch), hash('sha256', $jetonBot)]);
$AO = ["Authorization: Bearer $jetonOrch"];
$AB = ["Authorization: Bearer $jetonBot"];

section('API orchestrateur : authentification');
eq(401, http('GET', '/api/orch.php?action=sync')['code'], 'sans jeton : 401');
eq(401, http('GET', '/api/orch.php?action=sync', null, ['Authorization: Bearer ' . str_repeat('x', 40)])['code'], 'mauvais jeton : 401');
eq(401, http('GET', '/api/orch.php?action=sync', null, $AB)['code'], 'jeton du bot refusé sur l\'API orchestrateur');
$r = http('GET', '/api/orch/sync', null, $AO);
eq(200, $r['code'], 'jeton orchestrateur accepté (URL réécrite /api/orch/sync)');
eq(1, $r['json']['schema'] ?? null, 'réponse sync au format attendu');
eq(405, http('GET', '/api/orch.php?action=events', null, $AO)['code'], 'events en GET : 405');
eq(400, http('POST', '/api/orch.php?action=events', null, $AO, '{pas du json')['code'], 'JSON invalide : 400');
ok(q1("SELECT last_seen FROM arcadia_mc_server WHERE role='orchestrateur'") !== null, 'dernière visite de l\'orchestrateur enregistrée');

section('API bot : parcours complet par Discord');
$bot = fn(array $b) => http('POST', '/api/bot.php', $b, $AB);
eq(401, http('POST', '/api/bot.php', ['op' => 'moi', 'discord_id' => '400000000000000001'], $AO)['code'], 'jeton orchestrateur refusé sur l\'API bot');
$r = $bot(['op' => 'moi', 'discord_id' => '400000000000000001', 'discord_name' => 'Hôte Discord']);
eq(200, $r['code'], 'compte créé à la première commande');
eq(false, $r['json']['compte']['linked'], 'compte pas encore lié');
// Le lobby donne un code (via l'orchestrateur), le joueur le saisit sur Discord
http('POST', '/api/orch.php?action=events', ['events' => [['key' => 'link:1', 'kind' => 'link_code', 'data' => ['uuid' => '0a0a0a0a-0000-4000-8000-000000000001', 'name' => 'HoteMC', 'code' => 'K7M2Q9RX4T', 'expires_at' => time() + 600]]]], $AO);
$r = $bot(['op' => 'lier', 'discord_id' => '400000000000000001', 'code' => 'K7M2Q9RX4T']);
eq(200, $r['code'], '/fk lier accepté');
eq('HoteMC', $r['json']['mc_name'] ?? null, 'compte lié au pseudo Minecraft');
foreach ([2, 3] as $i) {
    http('POST', '/api/orch.php?action=events', ['events' => [['key' => "link:$i", 'kind' => 'link_code', 'data' => ['uuid' => "0a0a0a0a-0000-4000-8000-00000000000$i", 'name' => "Ami$i", 'code' => "K7M2Q9RX4$i", 'expires_at' => time() + 600]]]], $AO);
    $bot(['op' => 'lier', 'discord_id' => "40000000000000000$i", 'discord_name' => "Ami $i", 'code' => "K7M2Q9RX4$i"]);
}
$r = $bot(['op' => 'maps', 'discord_id' => '400000000000000001', 'version' => '1.8.9', 'paid' => false]);
eq(['lisiere-189'], array_column($r['json']['maps'], 'id'), 'maps gratuites 1.8.9 seulement');
$r = $bot(['op' => 'creer', 'discord_id' => '400000000000000001', 'options' => ['version' => '1.8.9', 'map' => 'lisiere-189', 'teams' => 2, 'team_size' => 2]]);
eq(200, $r['code'], '/fk creer');
$code = $r['json']['partie']['code'] ?? '';
foreach ([2, 3] as $i) eq(200, $bot(['op' => 'rejoindre', 'discord_id' => "40000000000000000$i", 'code' => $code])['code'], "/fk rejoindre (ami $i)");
eq(200, $bot(['op' => 'equipe', 'discord_id' => '400000000000000002', 'team' => 'bleu'])['code'], '/fk equipe');
eq(200, $bot(['op' => 'lancer', 'discord_id' => '400000000000000001'])['code'], '/fk lancer');
$r = $bot(['op' => 'statut', 'discord_id' => '400000000000000003']);
eq('file', $r['json']['partie']['statut'] ?? null, '/fk statut : en file');
$r = $bot(['op' => 'code', 'discord_id' => '400000000000000003', 'code' => 'INEXISTANT']);
eq(400, $r['code'], '/fk code inconnu : erreur claire');
eq('Code inconnu.', $r['json']['error'] ?? null, 'message d\'erreur lisible');
eq(403, $bot(['op' => 'staff_offrir', 'discord_id' => '400000000000000003', 'target_discord_id' => '400000000000000003', 'n' => 5, 'motif' => 'triche'])['code'], 'commande staff sans rôle staff : 403');
eq(200, $bot(['op' => 'staff_offrir', 'staff' => true, 'discord_id' => '400000000000000009', 'target_discord_id' => '400000000000000003', 'n' => 2, 'motif' => 'concours'])['code'], '/fkadmin offrir');
eq(2, $bot(['op' => 'tickets', 'discord_id' => '400000000000000003'])['json']['compte']['tickets'] ?? null, '/fk tickets : 2');
eq(400, $bot(['op' => 'moi', 'discord_id' => 'abc'])['code'], 'discord_id invalide : 400');

section('Cycle orchestrateur par HTTP');
$s = http('GET', '/api/orch/sync', null, $AO)['json'];
$kinds = array_column($s['actions'], 'kind');
ok(in_array('creer_partie', $kinds, true) && in_array('compte_lie', $kinds, true), 'sync : création de partie et liaisons');
$r = http('POST', '/api/orch/ack', ['results' => array_map(fn($a) => ['id' => $a['id'], 'ok' => true], $s['actions'])], $AO);
eq(count($s['actions']), $r['json']['acked'] ?? null, 'ack de toutes les actions');
$r = http('POST', '/api/orch/events', ['events' => [
    ['key' => "$code:1", 'kind' => 'game_state', 'data' => ['code' => $code, 'stage' => 'READY', 'slot' => 'fk-1']],
    ['key' => 'live:1', 'kind' => 'live', 'data' => ['slots' => [['id' => 'fk-1', 'state' => 'READY', 'code' => $code, 'version' => '1.8.9', 'players' => 0], ['id' => 'fk-2', 'state' => 'FREE']], 'queue' => []]],
    ['key' => 'x:1', 'kind' => 'inconnu', 'data' => []],
]], $AO);
eq(["$code:1", 'live:1'], $r['json']['accepted'] ?? null, 'événements valides acceptés');
eq(1, count($r['json']['rejected'] ?? []), 'type d\'événement inconnu refusé');
$st = http('GET', '/api/public.php?action=statut')['json'];
eq([true, 2], [$st['en_ligne'] ?? null, count($st['slots'] ?? [])], 'statut public : en ligne, 2 slots');
ok(!str_contains(json_encode($st), $code), 'statut public : aucun code de partie exposé');
$n = $bot(['op' => 'notifications'])['json']['notifications'] ?? [];
ok(count(array_filter($n, fn($x) => $x['kind'] === 'slot_pret')) === 3, 'bot : 3 notifications « slot prêt » avec ID Discord');
ok(!empty($n[0]['discord_id']), 'notification adressée au bon compte Discord');
$bot(['op' => 'notifications_ack', 'ids' => array_column($n, 'id')]);
eq(0, count($bot(['op' => 'notifications'])['json']['notifications']), 'notifications accusées : plus renvoyées');
$live = $bot(['op' => 'live'])['json'];
eq('fk-1', $live['live']['slots'][0]['id'] ?? null, 'bot : état des slots pour le message de statut');

section('API joueur (site) : session et CSRF');
$hote = mc_account_by_discord('400000000000000001');
eq(401, http('GET', '/api/joueur.php?action=moi')['code'], 'non connecté : 401');
$r = http('GET', '/api/joueur.php?action=moi', null, ['X-Test-Login: ' . $hote['id']]);
eq(200, $r['code'], 'connecté : 200');
eq($code, $r['json']['partie']['code'] ?? null, 'espace joueur : partie en cours');
$csrf = $r['json']['csrf'] ?? '';
$cookie = 'Cookie: PHPSESSID=' . $r['cookie'];
eq(403, http('POST', '/api/joueur.php?action=annuler', [], [$cookie])['code'], 'POST sans jeton CSRF : 403');
eq(403, http('POST', '/api/joueur.php?action=annuler', [], [$cookie, 'X-CSRF-Token: faux'])['code'], 'POST avec mauvais CSRF : 403');
$r = http('POST', '/api/joueur.php?action=code', ['code' => 'NIMPORTE'], [$cookie, "X-CSRF-Token: $csrf"]);
eq(400, $r['code'], 'code promo inconnu sur le site : 400');
$r = http('POST', '/api/joueur.php?action=annuler', [], [$cookie, "X-CSRF-Token: $csrf"]);
eq(200, $r['code'], 'annulation par le site');
eq(404, http('POST', '/api/joueur.php?action=staff_offrir', ['n' => 50], [$cookie, "X-CSRF-Token: $csrf"])['code'], 'action staff impossible depuis l\'espace joueur');
mc_db()->prepare("UPDATE arcadia_mc_account SET banned=1, ban_reason='test' WHERE id=?")->execute([$hote['id']]);
eq(403, http('GET', '/api/joueur.php?action=moi', null, [$cookie])['code'], 'compte banni : 403');
mc_db()->prepare("UPDATE arcadia_mc_account SET banned=0 WHERE id=?")->execute([$hote['id']]);
eq(403, http('GET', '/lib/tickets.php')['code'], 'lib/ jamais servi');
eq(403, http('GET', '/sql/install.sql')['code'], 'sql/ jamais servi');

section('Webhook Stripe : signature et idempotence');
\Stripe\ApiRequestor::setHttpClient(new FauxStripe());
$k = mc_account_by_discord('400000000000000002');
$c = mc_checkout_start($k, 'un', '', true, true);
$p = mc_payment_get($c['payment_id']);
$evt = json_encode(['id' => 'evt_test_1', 'object' => 'event', 'type' => 'checkout.session.completed', 'api_version' => '2024-06-20',
                    'data' => ['object' => session_payee($p)]]);
$sign = function (string $payload, string $secret) { $t = time(); return "Stripe-Signature: t=$t,v1=" . hash_hmac('sha256', "$t.$payload", $secret); };
eq(400, http('POST', '/api/webhook.php', null, [$sign($evt, 'whsec_mauvais')], $evt)['code'], 'signature invalide : 400');
eq(400, http('POST', '/api/webhook.php', null, [], $evt)['code'], 'sans signature : 400');
$t0 = (int)mc_account_by_id((int)$k['id'])['tickets'];
eq(200, http('POST', '/api/webhook.php', null, [$sign($evt, 'whsec_test_arcadia_fk_secret')], $evt)['code'], 'webhook signé : 200');
eq(200, http('POST', '/api/webhook.php', null, [$sign($evt, 'whsec_test_arcadia_fk_secret')], $evt)['code'], 'même webhook renvoyé : 200');
eq($t0 + 1, (int)mc_account_by_id((int)$k['id'])['tickets'], 'double webhook : 1 seul ticket crédité');
$evt2 = json_encode(['id' => 'evt_test_2', 'object' => 'event', 'type' => 'charge.refunded', 'data' => ['object' => ['object' => 'charge', 'payment_intent' => 'pi_test_' . $p['id'], 'amount_refunded' => 1000]]]);
eq(200, http('POST', '/api/webhook.php', null, [$sign($evt2, 'whsec_test_arcadia_fk_secret')], $evt2)['code'], 'webhook remboursement');
eq($t0, (int)mc_account_by_id((int)$k['id'])['tickets'], 'remboursement Stripe : ticket retiré');

fin();
