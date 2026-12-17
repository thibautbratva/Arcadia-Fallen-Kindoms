# Projet : Arcadia Fallen Kingdoms

Tu vas construire de A à Z une plateforme qui permet à n'importe qui de s'inscrire, de créer sa propre partie de **Fallen Kingdoms (FK)** et d'y jouer avec ses amis sur un serveur Minecraft attribué automatiquement. Tout est piloté depuis **Discord** et depuis le site **https://arcadialife.shop/**. Je ne suis pas développeur : tu fais tout toi-même, tu testes ce que tu fais, et tu ne me sollicites que pour les actions que tu ne peux pas faire seul (listées à la fin).

Réponds-moi et écris toute la documentation **en français**.

---

## 1. Ce qui existe déjà (à étudier AVANT de coder)

### La machine (serveur dédié OVH, celui sur lequel tu tournes)
- Windows Server 2022, AMD Ryzen 5 5600X (6c/12t), 32 Go de RAM, ~216 Go libres sur C:.
- Installés : Node.js, Git, **Java 8 uniquement**. Pas de Docker, pas de Python.
- **Un serveur DayZ de production tourne déjà sur cette machine** (`C:\Dayz-Chernarus\...`). Tu n'y touches **jamais** : ni à ses fichiers, ni à ses ports, ni à ses tâches planifiées (« ArcadiaZ - Sauvegarde » à 5h00). Réserve-lui ~8 Go de RAM.
- Dossier du projet : `C:\MinecraftFK\` (vide, ce prompt mis à part).

### Le site (hébergement mutualisé OVH, PHP 8.3 + MySQL)
- Sources locales : `C:\Users\admin\Desktop\boutiquenews\` (dépôt git ; mise en ligne par FTP, faite par moi).
- Une section par jeu : `dayz/`, `life/`, `fivem/`, `MiniGame/`, etc. Bibliothèques communes dans `lib/` (Stripe PHP, Steam OpenID), outils communs dans `General/tools/tools.php` (dont `connect_database_site()`), panneau d'administration général dans `General/admin/`, secrets dans `General/tools/secrets.php` (sur le serveur OVH uniquement).
- **Modèle à suivre : la boutique DayZ** (`boutiquenews/dayz/`). Lis en particulier `config.php`, `api/server.php`, `api/status.php`, `api/shop.php`, `api/webhook.php`, `lib/achats.php`, `lib/livraison.php`, `admin.php`, `sql/install.sql`, ainsi que `C:\Users\admin\Desktop\boutique_dayz\LISEZMOI_mise_en_ligne.txt`. Tu y verras :
  - comment le serveur de jeu dialogue avec le site par un **jeton** (seule son empreinte est stockée en base ; le jeton lui-même ne va jamais sur le site ni dans git) ;
  - comment Stripe Checkout et son webhook sont branchés ;
  - comment l'admin est protégé (compte admin + panneau général avec mot de passe et 2FA) ;
  - comment les codes promo sont gérés ;
  - le découpage par boutique dans `General/admin/urssaf.php`.
- **Codes promo existants** : il y a une table `promotion` (`code`, `rate`, `max_uses`, `used_count`) utilisée par `MiniGame/Form/CheckPromo.php`, et une logique promo dans la boutique DayZ. Étudie-les et **réutilise ou étends ce système sans rien casser pour les autres boutiques** (ajout de colonnes nullables avec valeurs par défaut, ou table dédiée liée, à toi de choisir et de justifier dans le PLAN).
- Ne lis pas et n'affiche jamais le contenu des fichiers de jetons ou de secrets (`.jeton_serveur_dayz.txt`, `secrets.php`…).
- Respecte le style visuel et la charte Arcadia du site existant (logo `arcadia_logo.png`, CSS des autres sections, système i18n s'il existe).

### Le plugin FK de référence : https://github.com/syldium/FallenKingdom
- ⚠️ **Licence CC BY-NC-ND 4.0** (non commercial, pas d'œuvre dérivée). Notre service étant payant, **on ne peut ni utiliser ce plugin, ni le modifier, ni copier son code.**
- Tu peux lire son **wiki et son README** pour la liste des fonctionnalités et des règles FK attendues par les joueurs (les règles d'un jeu ne sont pas protégées). **Ne lis pas son code source** et ne t'en inspire pas ligne à ligne : on développe **notre propre plugin from scratch**.
- Note la démarche dans `docs/LICENCES.md`.

---

## 2. Contraintes non négociables

1. **2 parties FK maximum en même temps.** Au-delà, une file d'attente.
2. Tout tourne sur **cette machine**. Budget RAM : DayZ ~8 Go · Velocity 512 Mo · Lobby 1,5 Go · chaque serveur FK 5 Go en dernière version, 3 Go en 1.7.10/1.8.9 · bot + orchestrateur ~1 Go. Fixe des `-Xmx` stricts.
3. **Ouvert au public**, avec des **parties payantes** et des **parties gratuites** (voir section 4.7).
4. **Règles commerciales Mojang (Minecraft Usage Guidelines)** : faire payer l'accès à un serveur est autorisé, mais il est interdit de vendre un avantage en jeu. Une partie payante ne donne **aucun avantage en jeu** par rapport aux autres joueurs de la partie : seulement plus de durée, d'options et de confort. Mentionne « Non affilié à Mojang ni à Microsoft » sur le site.
5. **Trois versions de jeu au choix**, sélectionnées par le créateur de la partie (site et Discord). Le prix est le même pour toutes. Voir la section 4.9 pour le détail technique.
   - **FK 1.7.10**
   - **FK 1.8.9**
   - **FK Dernière version** : la dernière version de Minecraft Java supportée à la fois par Paper, Velocity et ViaVersion **au moment où tu développes** (Minecraft est passé à une numérotation 26.x : vérifie en ligne, ne te fie pas à ta mémoire).
   Java : garde le **Java 8 déjà installé** pour les serveurs 1.8, et installe en parallèle la **version de Java exigée par la dernière version** (vérifie : probablement Java 25).
6. **Sécurité** : seul le port **25565** (Velocity) est exposé publiquement. Les serveurs backend écoutent sur `127.0.0.1`. Forwarding : « modern » pour les serveurs récents ; pour les serveurs 1.8, forwarding « legacy » obligatoirement protégé par un jeton (type BungeeGuard ou équivalent), pour qu'aucune connexion directe ne puisse usurper un joueur. `online-mode` est activé sur le proxy. Aucun secret en clair dans git. Toutes les entrées utilisateur sont validées. Rate limiting sur les API du site, notamment sur la saisie des codes promo (anti brute-force).
7. **Tu ne fais jamais** : de mise en ligne FTP, de commit ou push git, de modification de la base de production, de création de produits Stripe en mode live, ni d'ouverture de port dans le pare-feu, **sans mon accord explicite**. Tu prépares tout et tu me dis quoi faire.

---

## 3. Architecture cible

```
Joueurs ──► play.arcadialife.shop:25565 (Velocity + plugin ArcadiaProxy)
                 ├─► Lobby   (127.0.0.1:30000)  dernière version + ViaVersion/ViaBackwards/ViaRewind
                 │                              (accepte les clients 1.7.10, 1.8.9 et récents)
                 ├─► FK-1    (127.0.0.1:30001)  ┐ slots réutilisés : à chaque nouvelle partie, le slot
                 └─► FK-2    (127.0.0.1:30002)  ┘ est recréé à partir du template de la VERSION choisie
                                                  (1.7.10, 1.8.9 ou dernière)
                          ▲
Bot Discord ──────► Orchestrateur (Node.js/TypeScript + SQLite, sur la machine)
                          │  ▲
                          ▼  │  HTTPS + jeton (l'orchestrateur INTERROGE le site : modèle « pull »
                    arcadialife.shop/minecraft/api/   comme DayZ, aucun port HTTP exposé ici)
                    (PHP + MySQL OVH : comptes, tickets, codes promo, paiements Stripe, historique, stats)
```

**Qui détient la vérité :**
- **Orchestrateur (SQLite local)** : état en direct (slots, file d'attente, parties en cours, processus).
- **Site (MySQL OVH)** : comptes, liaisons Discord/Minecraft, **solde de tickets**, codes promo, paiements, réglages admin (prix, slots gratuits…), historique des parties, statistiques.
- Synchronisation : l'orchestrateur récupère toutes les ~5 s les actions en attente et les réglages sur le site, et envoie au site les changements d'état et les résultats.
- **Un ticket est débité une seule fois** (idempotence), au moment où la partie démarre réellement, pas à la réservation.

Arborescence proposée dans `C:\MinecraftFK\` : `orchestrator/`, `discord-bot/` (ou un module de l'orchestrateur, à toi de juger), `plugins/arcadia-fk/`, `plugins/arcadia-proxy/`, `plugins/arcadia-lobby/`, `servers/velocity/`, `servers/lobby/`, `servers/slots/fk-1/`, `servers/slots/fk-2/`, `templates/maps/`, `templates/fk-base/`, `archives/`, `services/`, `docs/`. Les pages du site vont dans `boutiquenews/minecraft/`, sur le modèle de `dayz/`.

---

## 4. Les composants en détail

### 4.1 Plugin de jeu « ArcadiaFK » (Gradle multi-modules, écrit from scratch)
Le même plugin doit tourner sur les trois versions. Organisation imposée :
- `core` : toute la logique du jeu (phases, équipes, bases, score, victoire, stats, lecture de `game.json`, client HTTP vers l'orchestrateur). Java pur, **compilé en bytecode Java 8**, sans dépendance à une version de Bukkit.
- `platform-legacy` : adaptateur pour l'API Bukkit 1.8.8 (Java 8). Sert aux modes 1.7.10 et 1.8.9.
- `platform-modern` : adaptateur pour l'API Paper de la dernière version.
- Les règles et les tests ne sont écrits **qu'une seule fois**, dans `core`.

Configuration entièrement injectée par l'orchestrateur via un `game.json` au démarrage. Aucune config manuelle.
- **Équipes** : 2 à 4 équipes, couleurs, chat d'équipe, préfixes et tab.
- **Bases** : zone protégée autour du point de base de chaque équipe (taille configurable). Seuls ses membres peuvent y construire ou casser, sauf exceptions FK classiques (TNT, etc., configurables). Interdiction de poser wagonnets ou bateaux près d'une base ennemie.
- **Cycle de jeu** : compteur de jours (durée d'un jour configurable, 20 min par défaut), phases annoncées (préparation → PvP à partir du jour N → Nether au jour N → assauts à partir du jour N → End au jour N).
- **Victoire** : capture de base (rester X secondes dans la salle des coffres ou sur l'autel adverse sans être tué), élimination, ou fin de temps (classement aux points). Équipes éliminées en spectateur.
- **Commandes hôte** : `/fk start`, `/fk pause`, `/fk resume`, `/fk stop`, ainsi que kick et réassignation d'équipe avant le lancement.
- **Scoreboard** : jour, temps de jeu restant, phase, état des équipes.
- **Statistiques** par joueur : kills, morts, dégâts, blocs posés et cassés, minerais, temps de jeu, assauts réussis, capture finale. Envoyées à l'orchestrateur (HTTP sur 127.0.0.1 + jeton local) pendant et à la fin de la partie.
- **Anti-triche minimal** : anti-xray Paper (engine-mode 2), aucune commande de triche, journalisation.
- **Pause et reprise** (parties payantes) : sauvegarde complète du monde et de l'état de la partie pour reprendre plus tard sur n'importe quel slot libre.

### 4.2 Lobby + plugin « ArcadiaLobby »
- Mode aventure, spawn soigné aux couleurs Arcadia, menus (GUI) : ma partie, file d'attente, équipes.
- **Liaison de compte** : un joueur inconnu reçoit un code à usage unique à saisir sur Discord (`/fk lier <code>`) ou sur le site. Lie UUID Minecraft ↔ compte Discord, ce qui sert aussi d'anti multi-compte.
- Affiche la position dans la file d'attente et propose un message cliquable « Rejoindre ma partie » quand le slot est prêt.

### 4.3 Proxy Velocity + plugin « ArcadiaProxy »
- Serveurs `lobby`, `fk-1` et `fk-2` déclarés en statique.
- Contrôle d'accès : un joueur ne peut entrer sur `fk-N` que s'il appartient à la partie en cours sur ce slot (liste récupérée auprès de l'orchestrateur). Sinon, il est renvoyé au lobby.
- **Contrôle de version** : un joueur ne peut entrer dans la partie qu'avec la version de client prévue (voir 4.9). Sinon, il reste au lobby avec un message clair (« Cette partie se joue en 1.8.9 : relance Minecraft en 1.8.9 »). Le lobby affiche aussi la bonne version à chaque joueur dès qu'il a une partie.
- Fin de partie et crash d'un slot : tout le monde est renvoyé au lobby proprement.
- MOTD dynamique : nombre de slots libres et taille de la file d'attente.

### 4.4 Orchestrateur (Node.js LTS, TypeScript, SQLite via better-sqlite3)
- Gère le cycle de vie d'un slot : `libre → préparation (copie du template de la version choisie et de la map, injection de game.json) → démarrage (avec le bon Java et la bonne RAM pour cette version) → prêt → en jeu → fin → archivage des stats et de la map → nettoyage → libre`.
- Un slot n'est pas lié à une version : FK-1 peut accueillir une partie 1.8.9 puis une partie en dernière version.
- **File d'attente** : les parties payantes passent devant les parties gratuites. Respecte le **nombre de slots gratuits** réglé dans l'admin (section 4.7). Une partie n'est lancée que si l'hôte et au moins 2 joueurs sont liés.
- **Garde-fous** : l'hôte a 10 min pour se connecter une fois le slot prêt, sinon le slot est libéré **sans débiter de ticket**. 0 joueur pendant 10 min déclenche une pause automatique (partie payante) ou la fin de la partie (partie gratuite). Durée maximale selon le type de partie. 1 partie active ou en attente par compte. Cooldown entre deux créations gratuites.
- **Remboursement automatique** : si une partie payante est perdue à cause d'un crash non récupérable de notre côté, le ticket est recrédité et le joueur est prévenu.
- Surveillance : le serveur est relancé s'il plante (la partie reprend depuis la dernière sauvegarde automatique), et toute dérive de RAM est surveillée.
- Synchronisation avec le site (voir section 3) et API locale (127.0.0.1 uniquement) pour les plugins et le bot.
- Logs structurés et rotation des logs.

### 4.5 Bot Discord (discord.js v14, commandes slash)
- `/fk creer` : assistant de création. Il demande d'abord **la version (1.7.10, 1.8.9 ou dernière version)**, puis **partie payante (1 ticket) ou gratuite**, puis la map (seulement celles compatibles avec la version), le nombre et la taille des équipes, la durée d'un jour, les jours PvP et assaut, et la durée max. Les options réservées aux parties payantes sont grisées en gratuit. S'il n'a pas de ticket, il reçoit un bouton vers l'achat sur le site.
- `/fk rejoindre <code>`, `/fk equipe`, `/fk lancer`, `/fk pause`, `/fk reprendre`, `/fk statut`, `/fk annuler`, `/fk file`, `/fk lier`, `/fk profil`, `/fk classement`, `/fk programmer` (partie payante : réserver un créneau).
- `/fk tickets` : solde de tickets et historique.
- `/fk code <CODE>` : utiliser un code promo (même logique que sur le site).
- **Commandes staff** (rôle Discord staff configurable) : `/fkadmin offrir <@joueur> <nombre>` pour créditer des tickets, `/fkadmin code` pour générer un code promo rapide, `/fkadmin slots-gratuits <0-2>`, `/fkadmin stop <partie>`. Toutes ces actions sont journalisées.
- **Salons vocaux temporaires** : une catégorie par partie, un vocal par équipe. Les joueurs déjà en vocal y sont déplacés au lancement, et tout est supprimé à la fin.
- Un **message de statut auto-mis à jour** dans un salon dédié : les 2 slots (avec le type gratuit ou payant), les parties en cours et la file d'attente.
- **Résultats de fin de partie** : embed soigné (vainqueur, MVP, stats clés, durée), avec lien vers la page de la partie sur le site.
- Messages privés de notification : slot prêt, c'est ton tour, partie programmée dans 15 min, ticket remboursé.

### 4.6 Site : section `boutiquenews/minecraft/`
- **Page vitrine** : présentation du concept, règles FK, état des serveurs en direct, prix et comparatif gratuit/payant, adresse du serveur, bouton « Rejoindre le Discord ».
- **Connexion via Discord (OAuth2)**, liaison avec le compte Minecraft par le code du lobby.
- **Espace joueur** : créer ou rejoindre une partie (mêmes options que le bot, **choix de la version en premier**, présenté sous forme de 3 cartes visuelles 1.7.10 / 1.8.9 / dernière version avec une phrase d'explication chacune), solde de tickets, champ « J'ai un code promo », sa partie en cours, son historique, ses stats cumulées.
- **Pages publiques** : page de chaque partie terminée (résultats, stats, version jouée), profil public, classement général et mensuel, filtrable par version.
- **Achat de tickets via Stripe Checkout** (réutilise `lib/stripe` et le modèle de webhook DayZ). Le webhook crédite les tickets de façon idempotente. Les codes promo de réduction s'appliquent au paiement.
- **Admin** (`minecraft/admin.php`, même protection que l'admin DayZ) :
  - slots en direct, file d'attente, forcer l'arrêt d'une partie, bannir un compte, gérer les maps ;
  - **réglages** : prix d'une partie (10 € par défaut), **nombre de slots gratuits (0 à 2)**, durées max, limites de joueurs, cooldowns ;
  - **codes promo** (voir 4.7) : créer, modifier, désactiver, voir qui les a utilisés ;
  - **offrir des tickets** directement à un compte, avec un motif ;
  - historique des paiements, remboursements et litiges Stripe, journal de toutes les actions staff.
- Ajoute « Minecraft FK » au découpage de `General/admin/urssaf.php`. Les tickets offerts par code promo ou par le staff comptent **0 €** de chiffre d'affaires.
- API : `minecraft/api/*.php` pour l'orchestrateur, authentifiée par jeton (empreinte en base) et protégée par `.htaccess` comme dans `dayz/`.
- SQL : `minecraft/sql/install.sql`, idempotent (sans danger si relancé).
- Mets à jour les CGV, la confidentialité et les mentions légales pour Minecraft FK (données collectées : Discord ID, UUID et pseudo Minecraft, stats ; conditions de remboursement des tickets ; droit de rétractation pour un service numérique exécuté immédiatement).

### 4.7 Modèle économique : tickets, codes promo et slots gratuits

**Le ticket** : 1 ticket = 1 partie payante. Prix par défaut **10 €**, réglable dans l'admin. Prévois en option des packs réglables (ex. 3 tickets), désactivés par défaut. Un ticket n'expire pas.

**Les codes promo** (créés par le staff dans l'admin, ou en rapide via Discord) :
- Type **« Partie offerte »** : crédite N tickets sur le compte. C'est ce qui me permet d'offrir des parties au lancement.
- Type **« Réduction »** : X % sur l'achat de tickets (compatible avec le système `promotion` existant).
- Options : nombre d'utilisations max au total (0 = illimité), max 1 par compte par défaut, date d'expiration, note interne (pour qui, pourquoi), actif ou désactivé.
- Utilisable sur le site et avec `/fk code`. Chaque utilisation est journalisée (compte, date, tickets crédités).

**Les slots gratuits** : un réglage admin **« nombre de slots gratuits » (0, 1 ou 2)**.
- **2** : toutes les parties peuvent être gratuites (période de lancement), les parties payantes restant prioritaires dans la file.
- **1** : un slot accepte les parties gratuites, l'autre est réservé aux payantes (si aucune payante n'attend, une gratuite peut l'utiliser, sans jamais être coupée en cours).
- **0** : uniquement des parties payantes.
- Ce réglage s'applique sans redémarrage. Une partie en cours n'est jamais interrompue par un changement de réglage.

| | Partie gratuite | Partie payante (1 ticket) |
|---|---|---|
| Versions | 1.7.10, 1.8.9, dernière | 1.7.10, 1.8.9, dernière |
| Priorité dans la file | normale | prioritaire |
| Durée de jeu max | 2 h, en une session | 6 h, en plusieurs sessions |
| Pause et reprise plus tard | ❌ | ✅ (sauvegarde gardée 30 jours) |
| Partie programmée | ❌ | ✅ |
| Maps | 4 maps de base | toutes + options avancées |
| Joueurs max | 8 | 16 |
| Téléchargement de la map finale | ❌ | ✅ |
| Remboursement si crash de notre côté | — | ✅ automatique |

Toutes ces valeurs vont dans les réglages admin, pas dans le code.

### 4.8 Maps
- Une map est liée à une version : un monde de la dernière version ne peut pas être ouvert par un serveur 1.8. Prévois au moins **4 maps de départ par version** : génération aléatoire « seed contrôlée » (le terrain diffère selon la version), plus des maps préparées si tu peux en générer ou en trouver sous licence **compatible avec un usage commercial** (vérifie et note les licences dans `docs/LICENCES.md`).
- Chaque map a un fichier de description : nom, version(s), taille, nombre d'équipes supporté, positions des bases, bordure du monde, gratuite ou réservée aux parties payantes.

### 4.9 Les trois versions de jeu

| Mode | Logiciel serveur | Java | Clients acceptés en partie |
|---|---|---|---|
| **FK 1.8.9** | un fork 1.8.8 de Spigot/Paper **maintenu et légal à distribuer** (ex. PandaSpigot : vérifie l'état actuel et choisis le meilleur) | 8 (déjà installé) | 1.8.x uniquement (1.8.9 = même protocole que 1.8.8) |
| **FK 1.7.10** | le **même serveur 1.8.8** + **ViaRewind** (permet aux clients 1.7.10 de se connecter), avec des **règles « 1.7 »** activées par le plugin | 8 | 1.7.x uniquement |
| **FK Dernière version** | Paper (dernière version) | celle requise (probablement 25) | dernière version (et éventuellement les 2-3 précédentes via ViaBackwards, réglable dans l'admin) |

**Pourquoi la 1.7.10 n'utilise pas un vrai serveur 1.7.10** : les serveurs Bukkit/Spigot 1.7.10 ne sont plus distribuables légalement depuis 2014 et ne sont plus maintenus (failles connues), et un serveur Forge 1.7.10 nous obligerait à écrire un mod en plus du plugin. On joue donc avec un client 1.7.10 sur un serveur 1.8.8, avec les règles suivantes, appliquées par le plugin en mode 1.7 :
- les blocs, objets et créatures apparus en 1.8 sont **désactivés** : génération, craft, loot et spawn (prismarine et monuments océaniques, gardiens, slime block, bannières, porte-armures, lapins, trappe en fer, grès rouge, nouvelles pierres et portes, etc. : établis la liste exacte) ;
- vérifie avec ViaRewind ce qui s'affiche mal ou fonctionne mal pour un client 1.7.10 (enchantement, enclume, potions, titres, scoreboard, tab, particules) et adapte le plugin : par exemple, pas de « titles » en 1.7, utiliser le chat ou le scoreboard à la place.
- Documente les différences restantes avec une « vraie » 1.7.10 dans `docs/VERSIONS.md`, en français simple, pour que je puisse l'expliquer aux joueurs. Ajoute une phrase honnête à ce sujet sur la page du mode 1.7.10.

**Le lobby** tourne en dernière version avec ViaVersion + ViaBackwards + ViaRewind, pour que tout le monde (1.7.10, 1.8.9 et récent) puisse s'y connecter, se lier et attendre. Velocity accepte toutes ces versions de client.

**Plugins de compatibilité** : utilise uniquement des versions de ViaVersion, ViaBackwards et ViaRewind compatibles entre elles. Vérifie leurs licences (GPL : OK pour un usage sur serveur).

---

## 5. Exploitation sur la machine
- Java récent (version requise, voir 2.5) en Eclipse Temurin, installé en parallèle de Java 8. Chaque serveur est lancé avec **le Java de sa version, par chemin absolu** (ne change pas le `java` par défaut du système).
- Velocity, Lobby, orchestrateur et bot tournent en **services Windows** (WinSW ou NSSM) : démarrage automatique sans session ouverte, et redémarrage en cas de crash. Les serveurs FK sont des processus enfants gérés par l'orchestrateur.
- Flags JVM recommandés pour Paper et `-Xmx` stricts.
- **Sauvegardes** : base SQLite et archives de parties, chaque jour à **4h00** (pas 5h00, pour ne pas chevaucher DayZ), avec 7 jours conservés. Les sauvegardes de parties en pause sont conservées 30 jours.
- Pare-feu Windows : prépare la règle pour TCP 25565 entrant, **sans l'activer avant mon accord**.
- Script de supervision `docs/etat.ps1` : affiche l'état des services, des slots et la RAM utilisée.

---

## 6. Plan de travail (dans cet ordre)

Avance phase par phase. À la fin de chaque phase : lance les tests, vérifie que ça marche vraiment, puis écris un court récapitulatif (fait / testé / reste à faire). Passe ensuite à la suivante, sauf s'il te faut une action de ma part.

0. **Audit et plan** : lis l'existant (section 1). Écris `docs/PLAN.md` (choix techniques justifiés, schémas de données, protocole orchestrateur ↔ site ↔ plugins, intégration avec le système promo existant) et donne-moi la liste de ce dont tu as besoin de ma part.
1. **Socle** : Java, Velocity, Lobby, les **3 templates de serveur** (1.7.10, 1.8.9, dernière). Connexion locale testée de bout en bout pour chaque version, avec des **bots de test** (ex. mineflayer / node-minecraft-protocol, qui savent se connecter en 1.7.10, 1.8.9 et en version récente) : ils vérifient l'arrivée au lobby, le passage sur le bon slot et le refus d'une mauvaise version.
2. **Plugin ArcadiaFK** : `core` d'abord, avec des tests automatisés sur la logique (phases, victoire, stats), puis les deux adaptateurs. Une partie complète est testée **sur chaque version**, avec des durées de jour raccourcies (ex. 1 min) et des bots. Les règles « 1.7 » sont vérifiées en mode 1.7.10.
3. **Orchestrateur + ArcadiaProxy + ArcadiaLobby** : file d'attente, slots gratuits ou payants, cycle de vie complet des 2 slots, contrôle d'accès, crash et relance, garde-fous.
4. **Bot Discord** : toutes les commandes (joueurs et staff), vocaux temporaires, message de statut, résultats.
5. **Site** : vitrine, OAuth Discord, espace joueur, API orchestrateur, admin. Teste en local (PHP en ligne de commande, base de test) avant toute mise en ligne.
6. **Tickets, codes promo et Stripe** (mode test uniquement), remboursements, stats, profils, classement, parties programmées, pause et reprise. Teste notamment : double webhook (pas de double crédit), code promo épuisé, expiré ou déjà utilisé, ticket non débité si la partie ne démarre pas.
7. **Production** : services Windows, sauvegardes, durcissement sécurité, `docs/LISEZMOI_mise_en_ligne.txt` au même format que celui de DayZ (étapes numérotées : SQL, FTP, Stripe, Discord, DNS, pare-feu, vérifications), et `docs/GUIDE_ADMIN.md` en langage simple pour moi (comment offrir des parties, créer un code promo, régler les slots gratuits, changer le prix, arrêter une partie).

**Réglages de lancement** (à mettre par défaut) : 2 slots gratuits, prix 10 €, et un exemple de code promo « Partie offerte » désactivé que je pourrai activer.

---

## 7. Ce que tu devras me demander (et uniquement ça)
- Créer l'application et le bot Discord (Developer Portal) et me donner les étapes exactes : token du bot, client ID/secret OAuth2, URL de redirection, ID du serveur Discord, des salons et du rôle staff.
- Les clés Stripe (test puis live) et la création du webhook.
- L'enregistrement DNS `play.arcadialife.shop` → IP du dédié (et éventuellement un enregistrement SRV).
- La mise en ligne FTP, l'exécution du SQL dans phpMyAdmin, l'ajout des secrets dans `General/tools/secrets.php`.
- La validation des prix et des limites, et l'ouverture du port 25565.
- Toute décision qui change ce qui est écrit ici.

Pour chaque demande, donne-moi les étapes à suivre clic par clic. Dès que j'ai répondu, reprends où tu en étais.
