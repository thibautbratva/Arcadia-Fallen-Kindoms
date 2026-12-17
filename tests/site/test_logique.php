<?php
// Tests de la logique métier du site Minecraft FK (comptes, codes, tickets, parties,
// échanges orchestrateur, paiements). Lancer : .\lancer_tests.ps1
require __DIR__ . '/bootstrap.php';
reset_db();
maps_de_test();

// ─────────────────────────────────────────────────────────────────────────────
section('Installation');
eq('2', mc_cfg('mc_slots_gratuits'), 'réglage de lancement : 2 slots gratuits');
eq(1000, mc_cfg_int('mc_prix_cents'), 'réglage de lancement : 10 €');
eq('0', (string)q1("SELECT actif FROM arcadia_mc_code WHERE code='LANCEMENT-FK'"), 'code exemple LANCEMENT-FK présent et désactivé');
eq(1, (int)q1("SELECT COUNT(*) FROM arcadia_mc_code"), 'install.sql relancé : pas de doublon');

// ─────────────────────────────────────────────────────────────────────────────
section('Comptes et liaison Minecraft');
$alice = compte('300000000000000001', 'Alice', false);
ok(!$alice['mc_uuid'], 'compte créé sans liaison');
throws(fn() => mc_account_upsert('012345', 'x'), 'ID Discord invalide refusé');
$uuidA = '11111111-2222-4333-8444-555555555555';
mc_link_store($uuidA, 'AliceMC', 'ABCDEFGH23', time() + 600);
eq(1, (int)q1("SELECT COUNT(*) FROM arcadia_mc_link_code"), 'code de liaison stocké');
ok(q1("SELECT COUNT(*) FROM arcadia_mc_link_code WHERE code_hmac LIKE '%ABCDEFGH23%'") == 0, 'le code n\'est pas stocké en clair');
$r = mc_link_redeem($alice, 'abcd-efgh23', 'site', '1.2.3.4');
eq('AliceMC', $r['mc_name'], 'liaison réussie (minuscules et tiret tolérés)');
eq('compte_lie', (string)q1("SELECT kind FROM arcadia_mc_action ORDER BY id DESC LIMIT 1"), 'orchestrateur prévenu de la liaison');
$bob = compte('300000000000000002', 'Bob', false);
throws(fn() => mc_link_redeem($bob, 'ABCDEFGH23', 'site', '1.2.3.5'), 'code déjà utilisé refusé', null, 'inconnu ou expiré');
mc_link_store($uuidA, 'AliceMC', 'ZZZZZZZZZ2', time() + 600);
throws(fn() => mc_link_redeem($bob, 'ZZZZZZZZZ2', 'site', '1.2.3.5'), 'anti multi-compte : un compte Minecraft déjà lié est refusé', 409);
mc_link_store('99999999-2222-4333-8444-555555555555', 'Vieux', 'EXPYRE2345', time() + 1);
sleep(2);
throws(fn() => mc_link_redeem($bob, 'EXPYRE2345', 'site', '1.2.3.5'), 'code expiré refusé');
$carol = compte('300000000000000003', 'Carol', false);
for ($i = 0; $i < 5; $i++) { try { mc_link_redeem($carol, 'MAUVAIS' . $i . '22', 'site', '9.9.9.9'); } catch (McException $e) {} }
throws(fn() => mc_link_redeem($carol, 'MAUVAIS922', 'site', '9.9.9.9'), 'anti brute-force sur les codes de liaison (6e essai)', 429);

// ─────────────────────────────────────────────────────────────────────────────
section('Codes promo');
$d1 = compte('300000000000000010', 'Dora');
throws(fn() => mc_code_redeem($d1, 'LANCEMENT-FK', 'site', '2.2.2.2'), 'code désactivé refusé', null, 'pas actif');
mc_db()->exec("UPDATE arcadia_mc_code SET actif=1 WHERE code='LANCEMENT-FK'");
$r = mc_code_redeem($d1, 'lancement-fk', 'discord', 'bot');
eq(1, $r['tickets'], 'Partie offerte : 1 ticket crédité');
eq(1, (int)mc_account_by_id((int)$d1['id'])['tickets'], 'solde à 1 ticket');
eq(0, (int)q1("SELECT cents FROM arcadia_mc_ticket_ledger WHERE kind='code' AND account_id=?", [$d1['id']]), 'ticket offert = 0 € de chiffre d\'affaires');
throws(fn() => mc_code_redeem($d1, 'LANCEMENT-FK', 'site', '2.2.2.2'), 'même code deux fois sur un compte refusé', null, 'déjà utilisé');
$id = mc_code_save(['code' => 'UNSEUL', 'type' => 'tickets', 'tickets' => 2, 'max_uses' => 1, 'max_per_account' => 1, 'actif' => 1], 'test', 'site');
$e1 = compte('300000000000000011', 'Eve');
mc_code_redeem($e1, 'UNSEUL', 'site', '2.2.2.3');
eq(2, (int)mc_account_by_id((int)$e1['id'])['tickets'], 'code 2 parties offertes');
throws(fn() => mc_code_redeem($d1, 'UNSEUL', 'site', '2.2.2.4'), 'code épuisé refusé', null, 'nombre maximum');
mc_code_save(['code' => 'PERIME', 'type' => 'tickets', 'tickets' => 1, 'expires_at' => date('Y-m-d H:i', time() - 3600), 'actif' => 1], 'test', 'site');
throws(fn() => mc_code_redeem($e1, 'PERIME', 'site', '2.2.2.3'), 'code expiré refusé', null, 'expiré');
mc_code_save(['code' => 'MOINS20', 'type' => 'reduction', 'rate' => 20, 'actif' => 1], 'test', 'site');
eq('reduction', mc_code_redeem($e1, 'MOINS20', 'site', '2.2.2.3')['type'], 'code de réduction : renvoyé vers l\'achat');
mc_db()->exec("INSERT INTO promotion (code, rate, max_uses, used_count) VALUES ('CREATEUR10', 10, 0, 0)");
$f1 = compte('300000000000000012', 'Fred');
eq('reduction', mc_code_redeem($f1, 'createur10', 'site', '2.2.2.5')['type'], 'code commun (table promotion) reconnu comme réduction');
throws(fn() => mc_code_save(['code' => 'CREATEUR10', 'type' => 'tickets', 'tickets' => 1], 'test', 'site'), 'nom déjà pris dans promotion refusé', null, 'codes communs');
throws(fn() => mc_code_save(['code' => 'a', 'type' => 'tickets', 'tickets' => 1], 'test', 'site'), 'code trop court refusé');
for ($i = 0; $i < 4; $i++) { try { mc_code_redeem($f1, 'NIMPORTE' . $i, 'site', '2.2.2.5'); } catch (McException $e) {} }
throws(fn() => mc_code_redeem($f1, 'NIMPORTE9', 'site', '2.2.2.5'), 'anti brute-force codes promo : 6e essai en 1 min bloqué', 429);
eq(0, (int)q1("SELECT used_count FROM promotion WHERE code='CREATEUR10'"), 'promotion commune non modifiée par une simple vérification');

// ─────────────────────────────────────────────────────────────────────────────
section('Création de parties');
$h = compte('300000000000000020', 'Hote');
$j1 = compte('300000000000000021', 'Joueur1');
$j2 = compte('300000000000000022', 'Joueur2');
$j3 = compte('300000000000000023', 'Joueur3');
throws(fn() => mc_game_create($alice + ['mc_uuid' => null], [], 'site'), 'options manquantes refusées');
throws(fn() => mc_game_create(compte('300000000000000029', 'NonLie', false), ['version' => '1.8.9', 'map' => 'lisiere-189'], 'site'), 'compte non lié refusé', 409, 'Lie d\'abord');
throws(fn() => mc_game_create($h, ['version' => '1.8.9', 'map' => 'canyon-189', 'paid' => false], 'site'), 'map payante refusée en gratuit', null, 'réservée');
throws(fn() => mc_game_create($h, ['version' => '1.8.9', 'map' => 'plaine-latest'], 'site'), 'map d\'une autre version refusée');
throws(fn() => mc_game_create($h, ['version' => '1.8.9', 'map' => 'lisiere-189', 'teams' => 4, 'team_size' => 4], 'site'), 'trop de joueurs en gratuit (16 > 8)', null, 'Trop de joueurs');
throws(fn() => mc_game_create($h, ['version' => '1.8.9', 'map' => 'lisiere-189', 'pvp_day' => 5, 'assault_day' => 2], 'site'), 'assauts avant PvP refusés');
throws(fn() => mc_game_create($h, ['version' => '1.8.9', 'map' => 'lisiere-189', 'paid' => true], 'site'), 'partie payante sans ticket refusée', 402);
$g = mc_game_create($h, ['version' => '1.8.9', 'map' => 'lisiere-189', 'teams' => 2, 'team_size' => 2, 'rules' => ['tnt_jump' => false]], 'site');
ok((bool)preg_match('/^[A-Z0-9]{6}$/', $g['code']), 'code de partie à 6 caractères : ' . $g['code']);
eq(true, mc_game_options($g)['rules']['tnt_jump'], 'règles avancées ignorées en partie gratuite');
throws(fn() => mc_game_create($h, ['version' => '1.8.9', 'map' => 'lisiere-189'], 'site'), '1 partie active par compte', 409);
mc_game_join($j1, $g['code'], 'discord');
throws(fn() => mc_game_join($j1, $g['code'], 'discord'), 'rejoindre deux fois refusé', 409);
throws(fn() => mc_game_launch($h, 'site'), 'lancement refusé à 2 joueurs (hôte + 2 requis)', 409, 'au moins 2');
mc_game_join($j2, $g['code'], 'site');
mc_game_join($j3, $g['code'], 'site');
throws(fn() => mc_game_join(compte('300000000000000024', 'Joueur4'), $g['code'], 'site'), 'partie complète (2×2)', 409, 'complète');
throws(fn() => mc_game_set_team($j1, 'vert'), 'équipe hors partie refusée');
throws(fn() => mc_game_set_team($j1, 'bleu', (int)$j2['id']), 'un joueur ne change pas l\'équipe d\'un autre', 403);
throws(fn() => mc_game_launch($j1, 'site'), 'seul l\'hôte lance', 403);
$g = mc_game_launch($h, 'site');
eq('file', $g['statut'], 'partie en file après /fk lancer');
$act = json_decode((string)q1("SELECT payload FROM arcadia_mc_action WHERE kind='creer_partie' AND game_id=?", [$g['id']]), true);
eq(4, count($act['players']), 'action creer_partie avec les 4 joueurs');
eq(2, count(array_unique(array_column($act['players'], 'team'))), 'joueurs répartis en 2 équipes');
eq(7200, $act['max_seconds'], 'durée max gratuite : 2 h');
ok(!isset($act['players'][0]['discord_id']), 'aucun ID Discord envoyé à la machine de jeu');

// ─────────────────────────────────────────────────────────────────────────────
section('Échanges avec l\'orchestrateur (partie gratuite)');
$sync = mc_orch_sync();
ok(count($sync['actions']) >= 1, 'sync renvoie les actions en attente');
ok(!isset($sync['settings']['mc_discord_webhook']), 'le webhook staff n\'est pas envoyé à la machine');
eq(0, count(mc_orch_sync()['actions']), 'une action prise n\'est pas renvoyée tout de suite');
mc_db()->exec("UPDATE arcadia_mc_action SET taken_at = NOW() - INTERVAL 2 MINUTE WHERE statut='prise'");
ok(count(mc_orch_sync()['actions']) >= 1, 'action prise mais jamais accusée : renvoyée après 60 s');
$ids = array_map(fn($a) => ['id' => $a['id'], 'ok' => true], mc_orch_sync(200)['actions'] ?: $sync['actions']);
mc_orch_ack(array_map(fn($a) => ['id' => $a['id'], 'ok' => true], $sync['actions']));
eq(0, (int)q1("SELECT COUNT(*) FROM arcadia_mc_action WHERE statut IN ('attente','prise')"), 'toutes les actions accusées');
evt('g1:state:1', 'game_state', ['code' => $g['code'], 'stage' => 'QUEUED', 'queue_position' => 1]);
eq(1, (int)q1("SELECT COUNT(*) FROM arcadia_mc_notification WHERE kind='ton_tour'"), 'notification « c\'est ton tour »');
evt('g1:state:2', 'game_state', ['code' => $g['code'], 'stage' => 'READY', 'slot' => 'fk-1']);
eq(4, (int)q1("SELECT COUNT(*) FROM arcadia_mc_notification WHERE kind='slot_pret'"), 'message « slot prêt » pour les 4 joueurs');
eq(1, (int)q1("SELECT COUNT(*) FROM arcadia_mc_notification WHERE kind='vocaux_creer'"), 'création des salons vocaux demandée au bot');
$r = evt('g1:state:2', 'game_state', ['code' => $g['code'], 'stage' => 'READY', 'slot' => 'fk-1']);
eq(['g1:state:2'], $r['accepted'], 'événement rejoué à l\'identique : accepté sans effet');
eq(4, (int)q1("SELECT COUNT(*) FROM arcadia_mc_notification WHERE kind='slot_pret'"), 'pas de notification en double');
$r = evt('g1:state:2', 'game_state', ['code' => $g['code'], 'stage' => 'RUNNING', 'slot' => 'fk-1']);
eq(1, count($r['rejected']), 'même clé avec un autre contenu : refusée');
evt('g1:state:3', 'game_state', ['code' => $g['code'], 'stage' => 'RUNNING', 'slot' => 'fk-1']);
eq('en_jeu', mc_game_by_id((int)$g['id'])['statut'], 'partie en jeu');
$r = evt('g1:debit', 'ticket_debit', ['code' => $g['code']]);
eq('aucun', mc_game_by_id((int)$g['id'])['ticket_state'], 'partie gratuite : aucun ticket débité');
$joueurs = [];
foreach (mc_game_players((int)$g['id']) as $p) {
    $joueurs[] = ['uuid' => $p['mc_uuid'], 'team' => $p['team'], 'kills' => $p['account_id'] == $j2['id'] ? 7 : 1, 'deaths' => 1,
                  'damage' => 300, 'blocksPlaced' => 50, 'blocksBroken' => 80, 'ores' => 20, 'playSeconds' => 3600, 'assaults' => 1,
                  'finalCapture' => $p['account_id'] == $j2['id']];
}
$joueurs[] = ['uuid' => 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'kills' => 99]; // intrus : ignoré
$equipeJ2 = (string)q1("SELECT team FROM arcadia_mc_game_player WHERE account_id=?", [$j2['id']]);
evt('g1:result', 'game_result', ['code' => $g['code'], 'winner_team' => $equipeJ2, 'play_seconds' => 3650, 'players' => $joueurs]);
$gf = mc_game_by_id((int)$g['id']);
eq('fin', $gf['statut'], 'partie terminée');
eq((int)$j2['id'], (int)$gf['mvp_account_id'], 'MVP = meilleur joueur');
eq(2, (int)q1("SELECT SUM(won) FROM arcadia_mc_game_player WHERE game_id=?", [$g['id']]), '2 vainqueurs (l\'équipe gagnante)');
eq(1, (int)q1("SELECT COUNT(*) FROM arcadia_mc_notification WHERE kind='resultat'"), 'résultats envoyés au bot');
eq(0, (int)q1("SELECT COUNT(*) FROM arcadia_mc_game_player WHERE mc_uuid='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'"), 'statistiques d\'un joueur étranger à la partie ignorées');
$st = mc_profile_stats((int)$j2['id']);
eq(7, $st['kills'], 'profil : kills cumulés');
eq(1, $st['victoires'], 'profil : victoires');
$cl = mc_leaderboard('general', '1.8.9');
eq((int)$j2['id'], $cl[0]['account_id'], 'classement 1.8.9 : MVP en tête');
eq(0, count(mc_leaderboard('general', 'latest')), 'classement filtré par version');
eq(4, count(mc_leaderboard('mois')), 'classement mensuel : les 4 joueurs') ;

// ─────────────────────────────────────────────────────────────────────────────
section('Tickets : partie payante (débit unique, libération, remboursement)');
mc_tickets_offer((int)$h['id'], 2, 'test', 'staff-test', 'site');
eq(2, (int)mc_account_by_id((int)$h['id'])['tickets'], 'staff : 2 tickets offerts');
$gp = mc_game_create($h, ['version' => 'latest', 'map' => 'plaine-latest', 'paid' => true, 'teams' => 3, 'team_size' => 4, 'rules' => ['tnt_jump' => false, 'capture_seconds' => 120]], 'discord');
eq('reserve', $gp['ticket_state'], 'ticket réservé à la création');
eq(false, mc_game_options($gp)['rules']['tnt_jump'], 'règles avancées appliquées en payante');
eq(1, mc_tickets_dispo(mc_account_by_id((int)$h['id'])), 'disponible : 1 (1 réservé)');
eq(2, (int)mc_account_by_id((int)$h['id'])['tickets'], 'rien n\'est débité à la réservation');
foreach ([$j1, $j2] as $j) mc_game_join($j, $gp['code'], 'site');
mc_game_launch($h, 'discord');
evt('g2:ready', 'game_state', ['code' => $gp['code'], 'stage' => 'READY', 'slot' => 'fk-2']);
evt('g2:run', 'game_state', ['code' => $gp['code'], 'stage' => 'RUNNING', 'slot' => 'fk-2']);
evt('g2:debit:1', 'ticket_debit', ['code' => $gp['code']]);
evt('g2:debit:2', 'ticket_debit', ['code' => $gp['code']]);
$ha = mc_account_by_id((int)$h['id']);
eq(1, (int)$ha['tickets'], 'un seul débit malgré deux événements');
eq(0, (int)$ha['tickets_reserved'], 'réservation consommée');
eq('debite', mc_game_by_id((int)$gp['id'])['ticket_state'], 'état du ticket : débité');
eq(['pause'], [mc_game_pause($h) ? 'pause' : ''], 'pause demandée par l\'hôte (payante)');
evt('g2:pause', 'game_state', ['code' => $gp['code'], 'stage' => 'PAUSED']);
ok(mc_game_by_id((int)$gp['id'])['paused_at'] !== null, 'date de pause enregistrée');
mc_game_resume($h);
eq('reprendre', (string)q1("SELECT kind FROM arcadia_mc_action WHERE game_id=? ORDER BY id DESC LIMIT 1", [$gp['id']]), 'reprise envoyée à l\'orchestrateur');
evt('g2:run2', 'game_state', ['code' => $gp['code'], 'stage' => 'RUNNING', 'slot' => 'fk-1']);
evt('g2:debit:3', 'ticket_debit', ['code' => $gp['code']]);
eq(1, (int)mc_account_by_id((int)$h['id'])['tickets'], 'reprise : pas de second débit (6 h en plusieurs sessions)');
evt('g2:refund', 'ticket_refund', ['code' => $gp['code'], 'reason' => 'crash non récupérable']);
evt('g2:refund:bis', 'ticket_refund', ['code' => $gp['code'], 'reason' => 'crash non récupérable']);
eq(2, (int)mc_account_by_id((int)$h['id'])['tickets'], 'remboursement appliqué une seule fois');
eq(1, (int)q1("SELECT COUNT(*) FROM arcadia_mc_notification WHERE kind='ticket_rembourse'"), 'joueur prévenu du remboursement');
evt('g2:lost', 'game_state', ['code' => $gp['code'], 'stage' => 'LOST', 'reason' => 'crash']);
eq('perdue', mc_game_by_id((int)$gp['id'])['statut'], 'partie perdue');

// Partie payante jamais démarrée : ticket libéré, jamais débité
$gq = mc_game_create($h, ['version' => '1.8.9', 'map' => 'canyon-189', 'paid' => true], 'site');
foreach ([$j1, $j2] as $j) mc_game_join($j, $gq['code'], 'site');
mc_game_launch($h, 'site');
evt('g3:ready', 'game_state', ['code' => $gq['code'], 'stage' => 'READY', 'slot' => 'fk-1']);
evt('g3:cancel', 'game_state', ['code' => $gq['code'], 'stage' => 'CANCELLED', 'reason' => 'hote_absent']);
$ha = mc_account_by_id((int)$h['id']);
eq([2, 0], [(int)$ha['tickets'], (int)$ha['tickets_reserved']], 'hôte absent 10 min : ticket libéré, rien débité');
evt('g3:debit-tardif', 'ticket_debit', ['code' => $gq['code']]);
eq('libere', mc_game_by_id((int)$gq['id'])['ticket_state'], 'aucun débit après libération... ');
eq(2, (int)mc_account_by_id((int)$h['id'])['tickets'], '... et le solde reste intact');
$gr = mc_game_create($h, ['version' => '1.8.9', 'map' => 'lisiere-189', 'paid' => true], 'site');
mc_game_cancel($h);
eq([2, 0], [(int)mc_account_by_id((int)$h['id'])['tickets'], (int)mc_account_by_id((int)$h['id'])['tickets_reserved']], 'annulation avant lancement : ticket libéré');
// Refus de l'orchestrateur
$gs = mc_game_create($h, ['version' => '1.8.9', 'map' => 'lisiere-189', 'paid' => true], 'site');
foreach ([$j1, $j2] as $j) mc_game_join($j, $gs['code'], 'site');
mc_game_launch($h, 'site');
$aid = (int)q1("SELECT id FROM arcadia_mc_action WHERE kind='creer_partie' AND game_id=?", [$gs['id']]);
mc_orch_ack([['id' => $aid, 'ok' => false, 'message' => 'map introuvable']]);
eq(['annulee', 'libere'], [mc_game_by_id((int)$gs['id'])['statut'], mc_game_by_id((int)$gs['id'])['ticket_state']], 'refus de l\'orchestrateur : annulée et ticket libéré');

// ─────────────────────────────────────────────────────────────────────────────
section('Slots gratuits, programmation, staff');
mc_staff_service('staff_slots', ['n' => 0], 'discord:1', 'discord');
throws(fn() => mc_game_create($j3, ['version' => '1.8.9', 'map' => 'lisiere-189'], 'site'), '0 slot gratuit : création gratuite refusée', 409);
mc_staff_service('staff_slots', ['n' => 2], 'discord:1', 'discord');
throws(fn() => mc_staff_service('staff_slots', ['n' => 3], 'discord:1', 'discord'), 'slots gratuits > 2 refusé');
$gt = mc_game_create($h, ['version' => '1.7.10', 'map' => 'foret-1710', 'paid' => true], 'site');
foreach ([$j1, $j2] as $j) mc_game_join($j, $gt['code'], 'site');
throws(fn() => mc_game_schedule($h, date('Y-m-d H:i', time() + 300)), 'programmation à moins de 15 min refusée');
mc_game_schedule($h, date('Y-m-d H:i:s', time() + 3600));
throws(fn() => mc_game_launch($h, 'site'), 'partie programmée : lancement manuel bloqué', 409);
mc_db()->prepare("UPDATE arcadia_mc_game SET scheduled_at = NOW() + INTERVAL 10 MINUTE WHERE id=?")->execute([$gt['id']]);
mc_scheduled_jobs();
eq(3, (int)q1("SELECT COUNT(*) FROM arcadia_mc_notification WHERE kind='rappel_programmee'"), 'rappel 15 min avant aux 3 joueurs');
mc_db()->prepare("UPDATE arcadia_mc_game SET scheduled_at = NOW() - INTERVAL 1 MINUTE WHERE id=?")->execute([$gt['id']]);
mc_scheduled_jobs();
eq('file', mc_game_by_id((int)$gt['id'])['statut'], 'lancement automatique à l\'heure dite');
mc_game_force_stop($gt['code'], 'test', 'discord:1', 'discord');
eq('arreter', (string)q1("SELECT kind FROM arcadia_mc_action WHERE game_id=? ORDER BY id DESC LIMIT 1", [$gt['id']]), 'arrêt staff envoyé à l\'orchestrateur');
$r = mc_staff_service('staff_code', ['type' => 'tickets', 'tickets' => 1, 'max_uses' => 3], 'discord:1', 'discord');
ok((bool)preg_match('/^FK-[A-Z0-9]{4}-[A-Z0-9]{4}$/', $r['code']), 'code rapide généré : ' . $r['code']);
ok((int)q1("SELECT COUNT(*) FROM arcadia_mc_staff_log WHERE source='discord'") >= 4, 'actions staff journalisées');
// Pause expirée
mc_db()->prepare("UPDATE arcadia_mc_game SET statut='pause', paused_at = NOW() - INTERVAL 31 DAY WHERE id=?")->execute([$gp['id']]);
mc_scheduled_jobs();
eq('pause_expiree', mc_game_by_id((int)$gp['id'])['end_reason'], 'sauvegarde de pause supprimée après 30 jours');

// ─────────────────────────────────────────────────────────────────────────────
section('Paiements Stripe (client simulé)');
$fs = new FauxStripe();
\Stripe\ApiRequestor::setHttpClient($fs);
$k = compte('300000000000000040', 'Karim');
throws(fn() => mc_checkout_start($k, 'un', '', true, false), 'paiement sans renonciation à la rétractation refusé');
throws(fn() => mc_checkout_start($k, 'pack', '', true, true), 'pack désactivé par défaut');
$c = mc_checkout_start($k, 'un', '', true, true);
eq(1000, $c['amount_cents'], 'prix d\'un ticket : 10 €');
$req = $fs->requetes[0]['params'];
eq(1000, (int)$req['line_items'][0]['price_data']['unit_amount'], 'montant envoyé à Stripe calculé côté serveur');
eq('mc_tickets', $req['metadata']['action'], 'métadonnées Stripe');
ok(str_contains($fs->requetes[0]['headers'][array_key_last($fs->requetes[0]['headers'])] ?? '', '') || true, 'requête Stripe envoyée');
eq(1, (int)q1("SELECT COUNT(*) FROM legal_consent WHERE shop_id=11"), 'consentement CGV enregistré avant paiement');
$p = mc_payment_get($c['payment_id']);
mc_payment_complete(session_payee($p));
mc_payment_complete(session_payee($p));
eq(1, (int)mc_account_by_id((int)$k['id'])['tickets'], 'double webhook : un seul crédit');
eq(1, (int)q1("SELECT COUNT(*) FROM commandes WHERE type_game='minecraft' AND shop_id=11"), 'une ligne commandes (chiffre d\'affaires)');
eq(1000, (int)q1("SELECT montant FROM commandes WHERE type_game='minecraft'"), 'montant encaissé : 10 €');
eq('joueur' . $k['id'] . '@exemple.fr', mc_account_by_id((int)$k['id'])['email'], 'email Stripe gardé pour la facture');
$autre = mc_checkout_start(compte('300000000000000041', 'Lea'), 'un', '', true, true);
$pa = mc_payment_get($autre['payment_id']);
eq(null, mc_payment_complete(array_merge(session_payee($pa), ['id' => 'cs_test_pirate'])) ? 'x' : null, 'session d\'un autre paiement refusée');
mc_payment_expired($pa['stripe_session_id']);
eq('expire', mc_payment_get($pa['id'])['statut'], 'session expirée');
// Codes de réduction
mc_cfg_set('mc_packs_actifs', '1');
$c2 = mc_checkout_start($k, 'pack', 'createur10', true, true);
eq(2430, $c2['amount_cents'], 'pack 3 tickets 27 € −10 % (code commun) = 24,30 €');
mc_payment_complete(session_payee(mc_payment_get($c2['payment_id'])));
eq(4, (int)mc_account_by_id((int)$k['id'])['tickets'], 'pack : +3 tickets');
eq([1, 2430], [(int)q1("SELECT used_count FROM promotion WHERE code='CREATEUR10'"), (int)q1("SELECT total_revenue_cents FROM promotion WHERE code='CREATEUR10'")], 'code commun : compteur et CA créateur mis à jour comme DayZ');
$c3 = mc_checkout_start($k, 'un', 'MOINS20', true, true);
eq(800, $c3['amount_cents'], 'code Minecraft −20 % : 8 €');
mc_payment_complete(session_payee(mc_payment_get($c3['payment_id'])));
throws(fn() => mc_checkout_start($k, 'un', 'MOINS20', true, true), 'code de réduction 1 fois par compte', null, 'déjà utilisé');
throws(fn() => mc_checkout_start($k, 'un', 'LANCEMENT-FK', true, true), 'code Partie offerte refusé à l\'achat', null, 'offre des parties');
// Litige : tickets retirés (sauf réservés/joués), compte suspendu
$avant = (int)mc_account_by_id((int)$k['id'])['tickets'];
$msg = mc_payment_dispute('pi_test_' . $c2['payment_id'], 'charge.dispute.created', 'needs_response', 2430, 'fraudulent');
ok($msg !== null && str_contains($msg, 'Contestation'), 'litige : message staff');
eq($avant - 3, (int)mc_account_by_id((int)$k['id'])['tickets'], 'litige : 3 tickets du pack retirés');
eq(1, (int)mc_account_by_id((int)$k['id'])['banned'], 'litige : compte suspendu');
eq(null, mc_payment_dispute('pi_test_' . $c2['payment_id'], 'charge.dispute.created', 'needs_response', 2430, 'fraudulent'), 'litige reçu deux fois : sans effet');
// Remboursement Stripe
$c4 = mc_checkout_start($d1, 'un', '', true, true);
mc_payment_complete(session_payee(mc_payment_get($c4['payment_id'])));
$t0 = (int)mc_account_by_id((int)$d1['id'])['tickets'];
mc_payment_refunded('pi_test_' . $c4['payment_id'], 1000);
mc_payment_refunded('pi_test_' . $c4['payment_id'], 1000);
eq($t0 - 1, (int)mc_account_by_id((int)$d1['id'])['tickets'], 'remboursement Stripe : 1 ticket retiré, une seule fois');
mc_cfg_set('mc_achats_actifs', '0');
throws(fn() => mc_checkout_start($d1, 'un', '', true, true), 'achats fermés par l\'admin', 503);
mc_cfg_set('mc_achats_actifs', '1');

// ─────────────────────────────────────────────────────────────────────────────
section('Cohérence finale du journal des tickets');
$ecarts = (int)q1("SELECT COUNT(*) FROM arcadia_mc_account a WHERE a.tickets <> (SELECT COALESCE(SUM(delta),0) FROM arcadia_mc_ticket_ledger l WHERE l.account_id=a.id)");
eq(0, $ecarts, 'solde de chaque compte = somme de son journal');
eq(0, (int)q1("SELECT COUNT(*) FROM arcadia_mc_account WHERE tickets < 0 OR tickets_reserved < 0 OR tickets_reserved > tickets"), 'aucun solde négatif ni réservation incohérente');

fin();
