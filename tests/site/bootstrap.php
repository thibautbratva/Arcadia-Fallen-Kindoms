<?php
// Banc de test du site Minecraft FK (base MariaDB locale de test, jamais la production).
putenv('ARCADIA_MC_TEST_SECRETS=' . __DIR__ . '/secrets_test.php');
$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
define('MC_SITE_ROOT', 'C:/Users/admin/Desktop/boutiquenews/minecraft');
require_once MC_SITE_ROOT . '/lib/service.php';
require_once MC_SITE_ROOT . '/lib/paiement.php';

if (SHARED_DB_NAME !== 'arcadia_test' || SHARED_DB_HOST !== '127.0.0.1') {
    fwrite(STDERR, "ARRÊT : la base n'est pas la base de test.\n");
    exit(2);
}

$GLOBALS['T'] = ['ok' => 0, 'ko' => 0, 'section' => ''];

function section(string $s): void { $GLOBALS['T']['section'] = $s; echo "\n== $s\n"; try { mc_db()->exec('DELETE FROM arcadia_mc_rate'); } catch (\Throwable $e) {} }

function ok(bool $cond, string $label): void {
    if ($cond) { $GLOBALS['T']['ok']++; echo "  ok   $label\n"; }
    else { $GLOBALS['T']['ko']++; echo "  ÉCHEC $label\n"; }
}

function eq(mixed $attendu, mixed $obtenu, string $label): void {
    ok($attendu === $obtenu, $label . ($attendu === $obtenu ? '' : ' (attendu ' . var_export($attendu, true) . ', obtenu ' . var_export($obtenu, true) . ')'));
}

// Vérifie que $fn lève une McException (code HTTP optionnel, extrait de message optionnel).
function throws(callable $fn, string $label, ?int $http = null, ?string $contient = null): void {
    try {
        $fn();
        ok(false, $label . ' (aucune erreur levée)');
    } catch (McException $e) {
        $bon = ($http === null || $e->http === $http) && ($contient === null || str_contains($e->getMessage(), $contient));
        ok($bon, $label . ($bon ? '' : ' (' . $e->http . ' : ' . $e->getMessage() . ')'));
    }
}

function fin(): never {
    $t = $GLOBALS['T'];
    echo "\nRésultat : {$t['ok']} réussis, {$t['ko']} en échec\n";
    exit($t['ko'] > 0 ? 1 : 0);
}

// Réinitialise complètement la base de test : tables partagées minimales + install.sql (lancé 2 fois).
function reset_db(): void {
    $db = mc_db();
    $db->exec('SET FOREIGN_KEY_CHECKS=0');
    foreach ($db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $t) $db->exec("DROP TABLE `$t`");
    run_sql_file(__DIR__ . '/fixtures.sql');
    run_sql_file(MC_SITE_ROOT . '/sql/install.sql');
    run_sql_file(MC_SITE_ROOT . '/sql/install.sql');
    mc_cfg_cache(true);
}

function run_sql_file(string $f): void {
    $sql = preg_replace('/^\s*--.*$/m', '', file_get_contents($f));
    foreach (array_filter(array_map('trim', explode(";\n", str_replace("\r\n", "\n", $sql)))) as $stmt) mc_db()->exec($stmt);
}

function q1(string $sql, array $a = []): mixed {
    $s = mc_db()->prepare($sql);
    $s->execute($a);
    return $s->fetchColumn();
}

// Compte de test lié (ou non) à un joueur Minecraft.
function compte(string $discordId, string $nom, bool $lie = true): array {
    $a = mc_account_upsert($discordId, $nom);
    if ($lie) {
        $uuid = sprintf('%08x-0000-4000-8000-%012x', crc32($discordId), crc32($nom));
        mc_db()->prepare("UPDATE arcadia_mc_account SET mc_uuid=?, mc_name=? WHERE id=?")->execute([$uuid, substr(preg_replace('/\W/', '', $nom), 0, 16), $a['id']]);
    }
    return mc_account_by_id((int)$a['id']);
}

function maps_de_test(): void {
    mc_event_maps(['maps' => [
        ['id' => 'lisiere-189', 'nom' => 'Lisière', 'version' => '1.8.9', 'gratuite' => true, 'actif' => true, 'equipes_min' => 2, 'equipes_max' => 4, 'taille' => 1200],
        ['id' => 'canyon-189', 'nom' => 'Canyon', 'version' => '1.8.9', 'gratuite' => false, 'actif' => true],
        ['id' => 'plaine-latest', 'nom' => 'Plaine', 'version' => 'latest', 'gratuite' => true, 'actif' => true],
        ['id' => 'foret-1710', 'nom' => 'Forêt', 'version' => '1.7.10', 'gratuite' => true, 'actif' => true],
    ]]);
}

// Envoie un lot d'événements comme l'orchestrateur.
function evt(string $key, string $kind, array $data): array {
    return mc_orch_events([['key' => $key, 'kind' => $kind, 'data' => $data]]);
}

// Faux client HTTP Stripe : enregistre les requêtes et répond comme l'API Stripe.
class FauxStripe implements \Stripe\HttpClient\ClientInterface {
    public array $requetes = [];
    public int $n = 0;
    public function request($method, $absUrl, $headers, $params, $hasFile, $apiMode = 'v1', $maxNetworkRetries = null) {
        $this->requetes[] = compact('method', 'absUrl', 'params', 'headers');
        $this->n++;
        if ($method === 'post' && str_ends_with($absUrl, '/v1/checkout/sessions')) {
            $id = 'cs_test_' . str_pad((string)$this->n, 10, '0', STR_PAD_LEFT);
            return [json_encode(['id' => $id, 'object' => 'checkout.session', 'url' => 'https://checkout.stripe.com/c/pay/' . $id,
                'livemode' => false, 'payment_status' => 'unpaid', 'metadata' => $params['metadata'] ?? []]), 200, []];
        }
        return [json_encode(['error' => ['message' => 'non simulé']]), 400, []];
    }
}

// Session Checkout payée, telle que Stripe l'enverrait dans le webhook.
function session_payee(array $payment, ?int $montant = null): array {
    return ['id' => $payment['stripe_session_id'], 'object' => 'checkout.session', 'payment_status' => 'paid', 'livemode' => false,
            'amount_total' => $montant ?? (int)$payment['amount_cents'], 'payment_intent' => 'pi_test_' . $payment['id'],
            'customer_details' => ['email' => 'joueur' . $payment['account_id'] . '@exemple.fr'],
            'metadata' => ['action' => 'mc_tickets', 'boutique' => 'minecraft', 'payment_id' => (string)$payment['id']]];
}
