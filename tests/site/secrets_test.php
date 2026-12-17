<?php
// Secrets de TEST uniquement (base MariaDB locale sur le port 3307, clés Stripe factices).
// Chargé par minecraft/config.php quand ARCADIA_MC_TEST_SECRETS pointe vers ce fichier.
define('SHARED_DB_HOST', '127.0.0.1');
define('SHARED_DB_PORT', 3307);
define('SHARED_DB_NAME', 'arcadia_test');
define('SHARED_DB_USER', 'arcadia_test');
define('SHARED_DB_PASS', trim(file_get_contents('C:/MinecraftFK/secrets/test/mariadb_app.txt')));
define('MC_LINK_SECRET', 'test-link-secret-0123456789abcdef0123456789abcdef');
define('MC_STRIPE_SECRET_KEY', 'sk_test_FAUSSE_CLE_DE_TEST_ARCADIA_FK');
define('MC_STRIPE_WEBHOOK_SECRET', 'whsec_test_arcadia_fk_secret');
define('MC_DISCORD_CLIENT_ID', '100000000000000001');
define('MC_DISCORD_CLIENT_SECRET', 'secret-oauth-de-test');
define('MC_SITE_URL_OVERRIDE', 'http://127.0.0.1:8099/minecraft');
define('MC_DISCORD_API_OVERRIDE', 'http://127.0.0.1:8098');
