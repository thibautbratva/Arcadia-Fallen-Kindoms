# Arcadia FK — ce qu'il te reste à faire pour Discord, le site et les paiements

Tout le code est prêt et testé en local. Les étapes ci-dessous demandent **ton compte** (Discord, Stripe, OVH),
ou ton **accord** (mise en ligne, base de production). Je ne fais aucune d'elles sans ton feu vert.

Chaque fois qu'un **secret** apparaît (jeton, clé, mot de passe), colle-le **toi-même** dans le fichier indiqué.
Ne me l'envoie pas dans la conversation.

---

## Où on en est (17 décembre 2026)

- Étapes 1 et 2 **faites** :
  - le bot « Arcadia FK » est sur le serveur Arcadia, et son jeton est rangé dans `secrets\discord-bot.env` ;
  - `config.json` est rempli et les commandes `/fk` et `/fkadmin` sont enregistrées ;
  - un essai de connexion a réussi.
- Aucun rôle staff dédié : `/fkadmin` est réservé aux administrateurs du serveur (rôle Owners). Pour l'ouvrir à un rôle, mettre son ID dans `staff_role_id` de `discord-bot\config.json`.
- Étape 3 : **pas de mode test, à ta demande.** Les paiements Minecraft utilisent directement la clé Stripe officielle des autres boutiques (`STRIPE_SECRET_KEY_LIVE`), et le secret du webhook officiel est reçu.
- Étape 4 : le bloc à coller est prêt, déjà rempli, dans `C:\MinecraftFK\secrets\secrets_php_a_coller.txt`. Il ne manque que le Client Secret OAuth de l'application Arcadia FK (sans lui, la connexion passe par l'application Discord actuelle du site).
- Étape 5 : à faire par FileZilla et phpMyAdmin, auxquels je n'ai pas accès.

## Étape 1 — Créer l'application et le bot Discord (10 minutes)

1. Ouvre https://discord.com/developers/applications et connecte-toi avec ton compte Discord.
2. Clique **New Application** (en haut à droite). Nom : `Arcadia FK`. Coche la case d'acceptation, puis **Create**.
3. Page **General Information** : sous **Application ID**, clique **Copy**. → C'est l'**ID de l'application** (pas un secret : tu peux me l'envoyer).
4. Menu de gauche **Bot** :
   - Clique **Reset Token**, confirme, puis **Copy**. → **Secret.**
     Ouvre `C:\MinecraftFK\secrets\discord-bot.env` avec le Bloc-notes. Colle le jeton juste après `DISCORD_TOKEN=` (sans espace). Enregistre.
   - Désactive **Public Bot** : toi seul pourras l'inviter.
   - Laisse les trois **Privileged Gateway Intents** désactivés : le bot n'en a pas besoin.
5. Menu de gauche **OAuth2** (connexion au site avec Discord) :
   - Section **Redirects** : clique **Add Redirect** et colle `https://arcadialife.shop/minecraft/auth/callback.php`, puis **Save Changes** en bas.
   - Section **Client information** : clique **Reset Secret** et copie-le. → **Secret.** Il ira dans `secrets.php` à l'étape 4.
6. Inviter le bot sur ton serveur Discord : ouvre ce lien en remplaçant `ID_APPLICATION` par l'ID copié au point 3 :
   `https://discord.com/oauth2/authorize?client_id=ID_APPLICATION&scope=bot+applications.commands&permissions=288443408`
   Choisis le serveur, puis **Continuer** et **Autoriser**.
   Permissions demandées :
   - voir les salons, envoyer des messages, intégrer des liens, lire l'historique ;
   - se connecter, parler, déplacer des membres ;
   - gérer les salons et gérer les rôles, pour les vocaux temporaires.

   Dans **Paramètres du serveur > Rôles**, laisse le rôle du bot **sous** tes rôles staff : il ne pourra alors toucher à aucun rôle important.

## Étape 2 — Préparer le serveur Discord (5 minutes)

1. Active le mode développeur : **Paramètres utilisateur > Avancés > Mode développeur**.
2. Crée trois salons textuels (les noms sont libres) :
   - `#fk-statut` : seul le bot écrit (dans les permissions du salon, retire « Envoyer des messages » à @everyone) ;
   - `#fk-resultats` : les résultats de fin de partie ;
   - `#fk-parties` : les invitations « Rejoindre » publiées à chaque nouvelle partie.
3. Crée un rôle `Staff FK` (**Paramètres du serveur > Rôles > Créer un rôle**) et donne-le aux personnes qui pourront utiliser `/fkadmin`. Les administrateurs du serveur y ont toujours accès.
4. Clic droit sur l'icône du serveur > **Copier l'identifiant du serveur**. Fais de même (clic droit > **Copier l'identifiant**) sur les 3 salons et sur le rôle.
5. **Envoie-moi** ces 5 identifiants et l'ID de l'application (étape 1.3). Ce ne sont pas des secrets.
   Je remplirai `C:\MinecraftFK\discord-bot\config.json`, j'enregistrerai les commandes `/fk` et je lancerai le bot pour un premier essai.

## Étape 3 — Stripe en mode test (5 minutes)

1. Ouvre https://dashboard.stripe.com et active **Mode test** (interrupteur en haut à droite).
2. **Développeurs > Clés API** : à la ligne **Clé secrète** (`sk_test_…`), clique **Révéler** et copie-la. → **Secret**, pour `secrets.php` (étape 4).
3. **Développeurs > Webhooks > Ajouter un endpoint** :
   - URL : `https://arcadialife.shop/minecraft/api/webhook.php`
   - Événements à sélectionner :
     - `checkout.session.completed`
     - `checkout.session.async_payment_succeeded`
     - `checkout.session.expired`
     - `charge.refunded`
     - `charge.dispute.created`
     - `charge.dispute.closed`
   - Clique **Ajouter l'endpoint**, puis sous **Secret de signature** clique **Révéler** et copie le `whsec_…`. → **Secret**, pour `secrets.php`.
   - Ce webhook ne fonctionnera qu'une fois le dossier `minecraft/` mis en ligne (étape 5).

Aucun produit Stripe n'est à créer : le prix est envoyé à chaque paiement depuis les réglages de l'admin.
Le mode réel (`sk_live_…`) viendra plus tard, avec ton accord.

## Étape 4 — Ajouter les secrets dans `General/tools/secrets.php` (sur OVH)

Ouvre ce fichier sur l'hébergement (par FileZilla : clic droit > **Afficher/Éditer**). Ajoute à la fin, avant un éventuel `?>` :

```php
// ── Arcadia FK (Minecraft) ──
define('MC_DISCORD_CLIENT_ID', 'ID_APPLICATION');           // étape 1.3 (pas secret)
define('MC_DISCORD_CLIENT_SECRET', 'COLLER_ICI');           // étape 1.5
define('MC_STRIPE_SECRET_KEY', 'sk_test_COLLER_ICI');       // étape 3.2
define('MC_STRIPE_WEBHOOK_SECRET', 'whsec_COLLER_ICI');     // étape 3.3
define('MC_LINK_SECRET', 'COLLER_ICI');                     // contenu de C:\MinecraftFK\secrets\site_secret_liaison.txt
```

Enregistre. FileZilla te demande de renvoyer le fichier sur le serveur : réponds **Oui**.

## Étape 5 — Mise en ligne (j'attends ton accord pour chaque point)

1. **Base de données** (phpMyAdmin OVH > ta base > onglet **SQL**), dans cet ordre :
   1. coller le contenu de `boutiquenews\minecraft\sql\install.sql`, puis **Exécuter**. Il ne crée que des tables `arcadia_mc_*` et des réglages `mc_*` ; il ne touche à aucune table existante, et le relancer est sans danger ;
   2. coller le contenu de `C:\MinecraftFK\deploiement\02_jetons_machines.sql`, puis **Exécuter**. Il contient seulement les empreintes des jetons, pas les jetons.
2. **FTP** : envoyer le dossier `boutiquenews\minecraft\` entier dans `/minecraft/` sur le site, et le fichier modifié `boutiquenews\General\admin\urssaf.php`. Ce fichier ajoute seulement la ligne « Minecraft FK » dans la répartition par boutique.
3. **Vérifications** :
   - https://arcadialife.shop/minecraft/ s'affiche ;
   - « Connexion Discord » mène à l'écran d'autorisation Discord « Arcadia FK » ;
   - https://arcadialife.shop/minecraft/sql/install.sql répond **403** (interdit).

## Validé le 17 décembre 2026

Tu as validé :
- **les prix** : 10 € la partie payante, pack de 3 à 27 € (désactivé par défaut) ;
- **les limites** :
  - 2 slots ouverts aux parties gratuites ;
  - gratuite : 8 joueurs et 2 h maximum ;
  - payante : 16 joueurs et 6 h maximum ;
  - 30 minutes entre deux parties gratuites d'un même joueur ;
  - parties en pause conservées 30 jours ;
- **les CGV**, y compris le remboursement des tickets non utilisés en cas d'arrêt définitif du service.

Tout se change ensuite dans l'admin, sans redémarrage.

Une seule information reste à ajouter dans `minecraft/Visuel/cgv.html` : le **médiateur de la consommation** (nom, site, adresse). La loi l'exige, et c'est le même manque que sur les CGV DayZ. Il suffit de me donner ces trois informations.
