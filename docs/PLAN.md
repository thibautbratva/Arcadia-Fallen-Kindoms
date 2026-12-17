# Arcadia Fallen Kingdoms — Plan technique (phase 0)

*Rédigé le 16/12/2026 après l'audit de la machine, du site `boutiquenews/` et des logiciels disponibles en ligne ce jour-là.*

Ce document dit **ce qu'on construit, avec quoi, et pourquoi**. Les points qui s'écartent du cahier des charges sont regroupés en section 1 : ils demandent ton accord.

---

## 1. Ce que l'audit a révélé (et qui change le cahier des charges)

### 1.1 Un serveur Arma 3 tourne aussi sur la machine → le budget RAM ne tient pas
Le cahier des charges réserve ~8 Go à DayZ, mais la machine fait aussi tourner **Arma 3 Life** (`C:\ARMA\…`, 6,2 Go, relancé toutes les 6 h par la tâche « Reboot ») et **MariaDB** (base locale d'Arma).

| Déjà utilisé | Go |
|---|---|
| DayZ | 7,3 |
| Arma 3 | 6,3 |
| MariaDB + Windows + services | ~3 à 4 |
| **Total** | **~17** sur 32 |

Le budget demandé (Velocity 0,5 + Lobby 1,5 + 2 × FK 5 Go + bot/orchestrateur 1) fait **13 Go de tas Java**, soit **~15 Go réellement occupés** (Java consomme ~15 % de plus que son `-Xmx`). Avec 2 parties en dernière version, on dépasserait 32 Go : Windows se mettrait à « swapper » et **DayZ et Arma ramerait**.

**Proposition (à valider) :**

| Composant | Demandé | Proposé |
|---|---|---|
| Velocity | 512 Mo | 512 Mo |
| Lobby | 1,5 Go | **1 Go** (personne n'y construit, petite carte) |
| Partie FK dernière version | 5 Go | **4 Go** (suffisant pour 16 joueurs sur une carte FK bordée de 1 000 × 1 000 blocs, pré-générée) |
| Partie FK 1.7.10 / 1.8.9 | 3 Go | **2,5 Go** |
| Orchestrateur + bot | 1 Go | 600 Mo |
| **Pire cas (2 parties « dernière »)** | 13 Go | **~10 Go de tas, ~11,5 Go réels** |

En plus, un **garde-fou mémoire** dans l'orchestrateur : une partie ne démarre que s'il reste au moins « RAM de la partie + 1,5 Go » de libre sur la machine. Sinon elle reste en file avec le message « serveurs pleins, démarrage dès que possible ». Toutes ces valeurs sont des réglages, modifiables sans toucher au code.

### 1.2 Velocity n'accepte qu'UN seul mode de transfert des joueurs (« forwarding »)
Le cahier des charges demande « modern » pour les serveurs récents et « legacy + jeton » pour les serveurs 1.8. La documentation officielle de Velocity est claire : *« Il n'est pas possible de mélanger les modes de forwarding »*, et le mode « modern » est incompatible avec les serveurs en dessous de 1.13.

**Choix retenu : mode `bungeeguard` pour tout le proxy** (= « legacy » + jeton secret, exactement ce que le cahier demande pour la 1.8, appliqué aussi au lobby et aux parties récentes).
- Chaque serveur (lobby, FK) vérifie le jeton dans la poignée de main et **refuse toute connexion sans le bon jeton**. Le contrôle est fait par nos propres plugins (événement `PlayerHandshakeEvent`, présent dans Paper 26.x et dans PandaSpigot), sans dépendance externe.
- Tous les serveurs écoutent sur `127.0.0.1` seulement, et seul le port 25565 sera ouvert : personne d'extérieur ne peut les joindre.
- Seule perte par rapport à « modern » : la signature cryptographique des messages de chat n'est pas transmise (on désactive `enforce-secure-profile` sur les serveurs). Ça n'a aucun effet pour les joueurs.

La seule autre option serait de renoncer à la 1.7.10 et à la 1.8.9. Je pars donc sur `bungeeguard`, sauf avis contraire.

### 1.3 Mode 1.7.10 : ViaRewind demande Java 17 ou plus
ViaVersion 5 (indispensable à ViaRewind) exige Java 17 minimum. Or le cahier des charges veut garder Java 8 pour les serveurs 1.8. Deux solutions, que je **testerai toutes les deux en phase 1** pour garder la plus fiable :
- **A (préférée, recommandée par les auteurs de Via)** : Via installé sur le serveur 1.8.8 du mode 1.7.10, ce serveur étant lancé avec Java 25. PandaSpigot fonctionne avec les Java récents (son README le dit). Le mode **1.8.9 reste sur Java 8**, comme demandé.
- **B** : Via installé sur le proxy Velocity (qui tourne déjà en Java 25). Les serveurs 1.8.8 restent tous en Java 8.

### 1.4 Le site est organisé autour de Steam, pas de Discord
Tous les comptes du site (table `user`, soldes `shop_credit`, paiements `shop_credit_payment`) sont rattachés à un **Steam ID**. Un joueur Minecraft n'a pas forcément Steam. La section Minecraft aura donc **ses propres comptes, identifiés par Discord** (connexion Discord OAuth2 uniquement), dans des tables à part préfixées `arcadia_mc_`. On ne touche ni aux comptes ni aux soldes existants.

### 1.5 Versions retenues (vérifiées en ligne le 16/12/2026)

| Logiciel | Version | Remarque |
|---|---|---|
| Minecraft « dernière version » | **26.3** | Paper 26.3 = dernière version **stable** (build 277). Paper 26.4 existe mais n'est qu'en « alpha » : on passera en 26.4 quand elle sera stable (simple changement de template). |
| Paper | 26.3 build 277 | Java 25 minimum |
| Velocity | 4.4.1 | Java 25 minimum, accepte les clients 1.7.2 → 26.4 |
| ViaVersion / ViaBackwards / ViaRewind | 5.13.0 / 5.13.0 / 4.2.1 | Publiées ensemble le 11/12/2026, compatibles entre elles. ViaRewind 4.2.1 corrige justement « la connexion 1.7 à travers Velocity ». |
| Serveur 1.8.8 | **PandaSpigot** build 228 | Maintenu (dernier commit le 16/12/2026), licence GPL-3.0, distribué en « paperclip » : le jar Mojang est téléchargé et patché sur notre machine, donc légal. |
| Java récent | Eclipse Temurin **25.0.5.1** (zip, installé dans `C:\MinecraftFK\runtime\`) | Le `java` du système (Java 8) n'est pas modifié. |
| Node.js | 22.19 (déjà installé, LTS) | |
| discord.js | 14.28 | |
| better-sqlite3 | 13.2 | |
| Services Windows | WinSW 2.15 (licence MIT) | |
| Bots de test | mineflayer 4.39 | Gère 1.7, 1.8 et jusqu'à **26.1** : en « dernière version », les bots se connecteront en 26.1 via ViaBackwards. Un vrai client 26.3 sera testé par toi une fois (5 min). |

### 1.6 Autres constats
- Le port 30033 est pris par TeamSpeak ; 30000-30002 sont libres. L'API locale de l'orchestrateur prendra **127.0.0.1:30100**.
- La tâche « Reboot » ne relance que le serveur Arma, pas la machine : pas de risque pour les parties FK.
- MariaDB locale = base de production d'Arma : **je n'y touche pas**. Pour tester le site, j'installe un PHP 8.3 et un MariaDB portables dans `C:\MinecraftFK\tools\` (port 3307, base de test jetable).
- Il faut **accepter l'EULA Minecraft** (`eula=true`) pour lancer un serveur : c'est un engagement de l'exploitant, donc le tien (voir section 9).

---

## 2. Architecture

```
Joueurs ──► play.arcadialife.shop:25565  Velocity 4.4.1 (Java 25, 512 Mo) + ArcadiaProxy
                 │  forwarding « bungeeguard » (jeton), online-mode = true
                 ├─► lobby  127.0.0.1:30000  Paper 26.3 + Via ×3 + ArcadiaLobby       (1 Go)
                 ├─► fk-1   127.0.0.1:30001  ┐ recréé à chaque partie depuis le template
                 └─► fk-2   127.0.0.1:30002  ┘ de la version choisie + ArcadiaFK
                              │ HTTP local + jeton (stats, état, heartbeat)
                              ▼
   Bot Discord ──HTTP local──► Orchestrateur (Node/TypeScript + SQLite)  127.0.0.1:30100
   (service séparé)                 │  HTTPS sortant + jeton (modèle « pull », toutes les 5 s)
                                    ▼
                    arcadialife.shop/minecraft/api/orch.php  (PHP 8.3 + MySQL OVH)
```

**Pourquoi le bot est un service séparé (et pas un module de l'orchestrateur)** : si Discord a une panne ou si le bot plante, les parties en cours ne sont pas touchées. Le bot ne parle qu'à l'API locale de l'orchestrateur, jamais directement au site ni aux serveurs.

**Pourquoi l'orchestrateur survit à son propre redémarrage** : les serveurs FK sont lancés détachés, avec un fichier PID. Si l'orchestrateur redémarre (mise à jour, crash), il « ré-adopte » les serveurs encore vivants (PID + port + heartbeat du plugin) au lieu de les tuer.

### Arborescence `C:\MinecraftFK\`
```
orchestrator/        Node/TS : slots, file, cycle de vie, sync site, API locale
discord-bot/         Node/TS : commandes slash, vocaux, statut, résultats
plugins/arcadia-fk/  Gradle : core (Java 8 pur) + platform-legacy + platform-modern
plugins/arcadia-proxy/   plugin Velocity
plugins/arcadia-lobby/   plugin Paper 26.3
servers/velocity/  servers/lobby/  servers/slots/fk-1/  servers/slots/fk-2/
templates/fk-base/{1.7.10,1.8.9,latest}/   serveur prêt à copier (jar, configs, plugins)
templates/maps/<version>/<map-id>/         monde + map.json
archives/            parties terminées (stats + map) et sauvegardes de pauses
runtime/             JDK 25 (Temurin), WinSW
tools/               PHP + MariaDB portables (tests uniquement)
tests/bots/          scénarios mineflayer
services/            fichiers WinSW, scripts de sauvegarde, règle pare-feu (non activée)
secrets/             jetons locaux (hors git, droits restreints)
docs/
```

---

## 3. Données

### 3.1 Site (MySQL OVH) — tables `arcadia_mc_*`, créées par `minecraft/sql/install.sql` (idempotent)

| Table | Rôle |
|---|---|
| `arcadia_mc_account` | Un compte = un Discord. `discord_id` unique, pseudo, avatar, **`mc_uuid` unique** (anti multi-compte), `mc_name`, `tickets` (solde en cache), `tickets_reserved`, `banned`, `last_free_game_at`. |
| `arcadia_mc_ticket_ledger` | Journal de **tous** les mouvements de tickets. Colonne `ref` **unique** = clé d'idempotence (`stripe:cs_…`, `debit:game:FK7KQ2`, `refund:game:FK7KQ2`, `code:12:acc:55`, `staff:<uuid>`). Un même événement reçu deux fois ne peut pas créditer ou débiter deux fois. `cents` = chiffre d'affaires associé (0 pour les tickets offerts). |
| `arcadia_mc_payment` | Paiements Stripe (session, PaymentIntent, nb de tickets, montant, promo, statut, litiges). |
| `arcadia_mc_code` / `arcadia_mc_code_use` | Codes promo propres à Minecraft (voir 3.3) et leur historique d'utilisation. |
| `arcadia_mc_link_code` | Codes de liaison à usage unique donnés au lobby (8 caractères, 15 min). |
| `arcadia_mc_game` | Historique des parties : code public, hôte, version, gratuite/payante, map, options, dates, durée jouée, vainqueur, MVP, résultat, **état du ticket** (`aucun / reserve / debite / rembourse / libere`). |
| `arcadia_mc_game_player` | Joueurs d'une partie : équipe, stats (kills, morts, dégâts, blocs posés/cassés, minerais, temps de jeu, assauts, capture finale, victoire). Sert au classement et aux profils. |
| `arcadia_mc_action` | File des demandes faites **sur le site** (créer, rejoindre, annuler, pause, arrêt forcé par l'admin…) que l'orchestrateur vient chercher. |
| `arcadia_mc_live` | Photo de l'état en direct (slots, file) envoyée par l'orchestrateur, pour la vitrine et l'admin. |
| `arcadia_mc_map` | Catalogue des maps (synchronisé depuis la machine), activable/désactivable dans l'admin. |
| `arcadia_mc_server` | Jeton de l'orchestrateur (empreinte SHA-256 seulement, comme `arcadia_dayz_server`). |
| `arcadia_mc_staff_log` | Journal de toutes les actions staff (site et Discord). |
| `arcadia_mc_rate` | Compteurs anti brute-force (par compte **et** par IP, stockés en base : contrairement à DayZ, une limite en session se contourne en supprimant ses cookies). |

Réglages : dans la table existante `admin_config`, clés préfixées `mc_` (prix, slots gratuits, durées, limites, cooldowns, packs, versions de client acceptées…). Valeurs de lancement : **2 slots gratuits, 10 €**, packs désactivés.

Numéro de boutique : **`shop_id = 11`** (Life = 2, DayZ = 10). Je te demanderai de vérifier qu'il est libre en prod avant la mise en ligne.

### 3.2 Orchestrateur (SQLite local)
`slots` (état, partie, PID, port, Java, RAM, heartbeat) · `games` (machine à états de chaque partie) · `queue` · `outbox` (événements à envoyer au site, avec clé d'idempotence et nouvelles tentatives tant que le site n'a pas confirmé) · `actions_done` (actions du site déjà traitées, pour ne jamais les exécuter deux fois) · `link_codes` · `settings` (copie des réglages du site) · `audit`.

### 3.3 Codes promo : table dédiée + réutilisation en lecture de `promotion`
La table `promotion` est **commune à toutes les boutiques** et **aucune ne filtre par boutique** (Life, DayZ, MiniGame acceptent n'importe quel code de la table). Conséquences :
- un code « Partie offerte » mis dans `promotion` (taux 0 %) deviendrait « valide » dans les autres boutiques ;
- une réduction réservée à Minecraft fuirait dans DayZ et Life.

**Choix :**
1. **Nouvelle table `arcadia_mc_code`** pour les codes Minecraft : type `tickets` (Partie offerte, N tickets) ou `reduction` (X %), utilisations max (0 = illimité), max par compte (1 par défaut), expiration, note interne, actif/désactivé, créé par. Chaque utilisation est journalisée dans `arcadia_mc_code_use`.
2. **Les codes existants de `promotion` restent acceptés** à l'achat de tickets, en réduction, exactement comme dans la boutique DayZ (lecture + incrément de `used_count` et `total_revenue_cents`). Les codes créateurs fonctionnent donc aussi sur Minecraft.
3. Aucune colonne ajoutée, aucune ligne modifiée dans `promotion` en dehors de cet incrément habituel : **rien ne change pour les autres boutiques**. L'admin Minecraft refuse de créer un code dont le nom existe déjà dans `promotion`.

Exemple livré par défaut : code `LANCEMENT-FK` (Partie offerte, 1 ticket, 1 par compte), **désactivé**.

### 3.4 Chiffre d'affaires (URSSAF)
Chaque achat payé par carte crée aussi une ligne dans `commandes` (`type_game = 'minecraft'`, `shop_id = 11`, `montant` = centimes encaissés), comme les autres boutiques. J'ajoute `'minecraft' => 'Minecraft FK'` dans `General/admin/urssaf.php`. Les tickets offerts (code ou staff) ne créent **aucune** ligne `commandes` : ils comptent 0 €.

---

## 4. Le ticket : réservé à la création, débité une seule fois au vrai démarrage

```
création payante ──► réservé (tickets_reserved +1, le solde doit couvrir toutes les réservations)
     │
     ├─ l'hôte ne vient pas en 10 min / annule / slot jamais prêt ──► libéré (rien de débité)
     └─ /fk start réussi (partie réellement lancée) ──► débité (ledger ref "debit:game:<code>")
                                                          │
                                       crash non récupérable de notre côté ──► remboursé
                                       (ledger ref "refund:game:<code>", message privé)
```
La réservation garantit que le ticket existe au moment du démarrage, même si le site est injoignable à cet instant : le débit part alors dans l'`outbox` et sera appliqué dès le retour du site, une seule fois grâce à la clé unique.

---

## 5. Protocoles

### 5.1 Orchestrateur → site (HTTPS, en-tête `X-Server-Token`, toutes les ~5 s)
`minecraft/api/orch.php?action=…` (réécrit en `/minecraft/api/orch/<action>` comme DayZ ; `lib/` et `sql/` interdits par `.htaccess`).

| Action | Sens | Contenu |
|---|---|---|
| `sync` | GET | Actions en attente du site, réglages `mc_*`, maps actives, comptes bannis modifiés depuis le dernier appel. |
| `ack` | POST | Résultat des actions traitées (id + ok/erreur + message pour le joueur). |
| `events` | POST | Lot d'événements de l'`outbox`, chacun avec sa clé unique : `game_created`, `game_state`, `ticket_reserve`, `ticket_debit`, `ticket_release`, `ticket_refund`, `game_result` (+ stats), `link_code`, `live` (photo des slots et de la file). Le site répond avec les clés acceptées. |
| `account` | POST | Appels synchrones demandés par le bot : solde et historique de tickets, utiliser un code, lier un compte, profil, classement, créer un lien d'achat. |

### 5.2 Plugins → orchestrateur (HTTP `127.0.0.1:30100`)
- **ArcadiaFK** : jeton propre à la partie, écrit dans son `game.json`. Envoie `ready`, `heartbeat` (toutes les 10 s : joueurs, jour, phase, TPS), `started`, `stats` (toutes les minutes + fin), `ended`, `paused`.
- **ArcadiaProxy / ArcadiaLobby** : jeton de service (fichier dans `secrets/`). Le proxy demande « ce joueur peut-il entrer sur fk-N, avec ce client ? » ; le lobby demande « ce joueur est-il lié, a-t-il une partie, quelle est sa position dans la file ? » et crée les codes de liaison.
- **Bot** : jeton de service également.

### 5.3 `game.json` (injecté dans le slot avant le démarrage)
Code de la partie, version et « mode 1.7 », équipes (nom, couleur, membres UUID), map (bordure, positions des bases, taille des bases), règles (durée du jour, jours PvP/Nether/assauts/End, règles FK…), durée max, type gratuit/payant, état de reprise éventuel (pour une partie mise en pause), URL et jeton de l'API locale.

### 5.4 Mise à jour du 16/12/2026 (phases 4 à 6 réalisées)
- **Le bot Discord parle uniquement au site** (`/minecraft/api/bot.php`, jeton du rôle `bot`), plus à l'orchestrateur : mêmes règles que l'espace joueur, et aucune API à exposer sur la machine pour le bot. L'action `account` du tableau 5.1 n'existe donc pas : elle est remplacée par `api/bot.php`.
- Le site attribue les codes de partie. Les notifications Discord (MP, vocaux, résultats) sont préparées par le site à partir des événements de l'orchestrateur, et le bot les relève toutes les 5 s.
- Authentification machine : `Authorization: Bearer <jeton>` (ou `X-Server-Token`), empreinte SHA-256 en base.
- Détail complet, à jour et testé : **`docs/PROTOCOLE_SITE.md`**. Ce qu'il reste à faire de ton côté : **`docs/PREPARATION_discord_site_paiements.md`**.
- 17/12/2026 : prix, limites et CGV **validés** par toi. Il ne manque que le nom du médiateur de la consommation dans les CGV.

---

## 6. Cycle de vie d'un slot et file d'attente

```
libre → préparation (copie du template de la version + map, écriture de game.json)
      → démarrage (Java et -Xmx de la version, garde-fou RAM)
      → prêt (plugin « ready » ; l'hôte a 10 min pour venir, sinon libéré sans débit)
      → en jeu (/fk start → débit du ticket)
      → fin  → archivage (stats + map zippée) → nettoyage → libre
```
- **Choix du slot** selon le réglage « slots gratuits » : 2 → tout le monde, payantes servies d'abord ; 1 → fk-1 accepte les gratuites, fk-2 est réservé aux payantes mais prête à une gratuite si aucune payante n'attend (et ne la coupe jamais) ; 0 → payantes seulement. Le réglage est relu à chaque décision : pas de redémarrage, jamais d'interruption.
- **Conditions de lancement** : l'hôte et au moins 2 joueurs liés ; 1 partie active ou en attente par compte ; délai entre deux créations gratuites.
- **Pause** (payantes) : sauvegarde du monde et de l'état → archive, le slot est libéré ; la reprise passe par la file et peut se faire sur n'importe quel slot. Sauvegarde gardée 30 jours. 0 joueur pendant 10 min → pause auto (payante) ou fin (gratuite).
- **Crash** : relance automatique depuis la dernière sauvegarde (le plugin sauvegarde le monde et l'état toutes les 5 min). Après 3 crashs en 30 min : partie perdue → remboursement auto si payante.
- **Surveillance** : RAM réelle de chaque processus Java, alerte Discord au-delà de 115 % du `-Xmx`.

---

## 7. Plugin ArcadiaFK (écrit à partir de zéro)

- **`core`** (Java 8 pur, sans Bukkit) : modèle de partie, phases et jours, équipes, bases et protection, captures, élimination, score aux points, stats, lecture de `game.json`, client HTTP. Toutes les règles sont testées ici (JUnit 5), une seule fois. Le `core` parle au jeu à travers des interfaces (`Platform`, `PlayerRef`, `BlockRef`, `Scheduler`, `Ui`…).
- **`platform-legacy`** (API PandaSpigot/Bukkit 1.8.8, Java 8) : modes 1.7.10 et 1.8.9. En mode 1.7 : pas de titles/actionbar (chat + scoreboard à la place), pas de mode spectateur 1.8 pour les éliminés (invisibilité + vol + mode aventure), blocs/objets/créatures 1.8 désactivés.
- **`platform-modern`** (API Paper 26.3) : dernière version, anti-xray Paper `engine-mode: 2`.
- Un seul jar par plateforme, construit par Gradle.

**Règles de jeu** (reprises des usages FK lus dans le wiki public, sans code) : jour de 20 min ; PvP, Nether, assauts (TNT) et End débloqués à un jour donné ; dans une base ennemie on ne peut poser que des blocs autorisés (torches, panneaux, feu, torches de redstone ; TNT à partir du jour d'assaut) ; options classiques : assauts au seau, perles de l'Ender, par le Nether, tours de TNT, coffres privés, limite de distance des coffres, blocs posables en grotte, pas de wagonnets/bateaux près d'une base ennemie. **Capture** : rester X secondes (90 s par défaut) dans la salle des coffres adverse sans mourir, avec une proportion minimale de l'équipe ; l'équipe capturée est éliminée et passe en spectateur. **Victoire** : dernière équipe debout, ou à la fin du temps, classement aux points (captures, kills, survie). Aucune commande de triche, tout est journalisé.

---

## 8. Sécurité (résumé)
- Port public unique : 25565 (règle pare-feu **préparée, non activée**).
- Serveurs sur `127.0.0.1`, jeton `bungeeguard` vérifié partout, `online-mode = true` sur le proxy.
- Jetons : orchestrateur ↔ site (empreinte seule en base), jeton par partie, jeton de service local. Rangés dans `C:\MinecraftFK\secrets\` (droits NTFS limités) et `General/tools/secrets.php` côté site. **Jamais dans git**.
- Site : requêtes préparées partout, CSRF, sessions sécurisées (comme DayZ), limites de débit en base (codes promo : 5 essais/min par compte, 20/h par IP), webhook Stripe signé, aucune donnée de jeu acceptée sans jeton.
- Admin Minecraft : même double protection que DayZ (compte admin + panneau général avec mot de passe et 2FA). Pour les admins sans Steam, je prévois une liste d'admins par **ID Discord** en plus.

---

## 9. Phases et ce dont j'aurai besoin de ta part

| Phase | Contenu | Besoin de toi |
|---|---|---|
| 1 Socle | Java 25, Velocity, Lobby, 3 templates, bots de test 1.7 / 1.8 / récent | **Acceptation de l'EULA Minecraft** (bloquant pour lancer un serveur) |
| 2 ArcadiaFK | core + tests, 2 adaptateurs, partie complète par version avec bots | — |
| 3 Orchestrateur + proxy + lobby | file, slots, garde-fous, crash/relance | — |
| 4 Bot Discord | toutes les commandes, vocaux, statut, résultats | Application + bot Discord (étapes détaillées le moment venu) |
| 5 Site | vitrine, OAuth Discord, espace joueur, API, admin (tests locaux) | — |
| 6 Tickets/promo/Stripe | mode test uniquement | Clés Stripe **test** |
| 7 Production | services, sauvegardes 4h00, LISEZMOI, GUIDE_ADMIN | FTP, SQL phpMyAdmin, secrets, DNS, clés Stripe live + webhook, ouverture du port 25565 |

Je n'effectue moi-même **aucun** envoi FTP, commit/push git, modification de la base de prod, action Stripe live ni ouverture de port.
