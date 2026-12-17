<?php
// Outil des tests d'intégration du bot Discord (appelé par discord-bot/tests/integration.test.ts).
//   php outil_bot.php preparer            base de test neuve + jeton bot + 3 joueurs liés (JSON)
//   php outil_bot.php etat CODE STAGE     événement d'état de l'orchestrateur (READY, RUNNING…)
//   php outil_bot.php resultat CODE       fin de partie avec statistiques
require __DIR__ . '/bootstrap.php';
$cmd = $argv[1] ?? '';
if ($cmd === 'preparer') {
    reset_db();
    maps_de_test();
    $jeton = 'bot_' . bin2hex(random_bytes(24));
    mc_db()->prepare("INSERT INTO arcadia_mc_server (nom, role, token_hash) VALUES ('bot test','bot',?)")->execute([hash('sha256', $jeton)]);
    $ids = [];
    foreach (['700000000000000001' => 'Hote', '700000000000000002' => 'Ami1', '700000000000000003' => 'Ami2'] as $id => $nom) { compte((string)$id, $nom); $ids[] = (string)$id; }
    echo json_encode(['jeton' => $jeton, 'joueurs' => $ids]);
} elseif ($cmd === 'etat') {
    $r = evt(bin2hex(random_bytes(6)), 'game_state', ['code' => $argv[2], 'stage' => $argv[3], 'slot' => 'fk-1']);
    echo json_encode($r);
} elseif ($cmd === 'resultat') {
    $g = mc_game_by_code($argv[2]);
    $joueurs = [];
    foreach (mc_game_players((int)$g['id']) as $p) {
        $joueurs[] = ['uuid' => $p['mc_uuid'], 'team' => $p['team'], 'kills' => $p['is_host'] ? 6 : 2, 'deaths' => 1, 'damage' => 200,
                      'blocksPlaced' => 10, 'blocksBroken' => 20, 'ores' => 15, 'playSeconds' => 3000, 'assaults' => 1, 'finalCapture' => (bool)$p['is_host']];
    }
    $hote = (string)q1("SELECT team FROM arcadia_mc_game_player WHERE game_id=? AND is_host=1", [$g['id']]);
    echo json_encode(evt(bin2hex(random_bytes(6)), 'game_result', ['code' => $g['code'], 'winner_team' => $hote, 'play_seconds' => 3100, 'players' => $joueurs]));
} else {
    fwrite(STDERR, "commande inconnue\n");
    exit(2);
}
