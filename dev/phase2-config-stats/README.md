# Arcadia FK : contrat de configuration et statistiques (phase 2)

Ce module isolé se place dans le futur **core Java 8**, partagé par les adaptateurs Bukkit et Paper. Pas de plugin déployé. Aucun port ouvert par les tests. Les sources de la phase 1 restent intactes.

## Rejouer les tests

Dans PowerShell sur la 141 : `cd C:\MinecraftFK\dev\phase2-config-stats`, puis `.\Check.ps1`. Le script compile en `--release 8` avec le JDK 25. Il utilise le lecteur strict `phase1\plugins\common\src\main\java\shop\arcadialife\fk\common\Json.java` en lecture seule et exécute les tests autonomes sur Java système 8 puis Java 25. Les tests ne requièrent ni Maven, ni Bukkit, ni JUnit. Une fois les modules réunis, le sous-projet core devra dépendre de common, sans dupliquer sa classe Json.

## Entrée de l’orchestrateur

Voir `fixtures/game.example.json` : entièrement fictif, **ne jamais utiliser tel quel pour un serveur**. Pour chaque lancement, l’orchestrateur fournit le nom réel de version (résoudre « latest » avant écriture) et un jeton aléatoire distinct, par exemple 32 octets aléatoires encodés en base64url sans padding ; protéger ce fichier par ACL et l’exclure des dépôts, logs et archives de maps. Le code n’affiche jamais ce jeton.

- `GameConfig.read(Path)` : fichier UTF-8 strict, 64 Kio maximum. `GameConfig.parse(String)` pour la validation en mémoire. Les inconnues, doublons, nombres fractionnaires pour un entier, UUID ambigus et combinaisons de modes incohérentes sont refusés.
- `schema:1` désigne une **nouvelle partie**. Pas de reprise implicite : un état de sauvegarde additionnel est rejeté tant que la restauration du jeu et du monde n’est pas branchée. Les 3 versions sont 1.7.10 (mode17=true), 1.8.9 et 26.3. Les maxima de lancement sont 8 joueurs / 2 h et 16 joueurs / 6 h ; les plafonds personnalisés de l’admin seront à rapprocher du schéma de l’orchestrateur en phase 3. Le minimum de comptes liés est une vérification d’identité de la file d’attente, pas du fichier.
- `borderRadius` : rayon horizontal (origine 0,0), bornes de blocs protégés strictement à l’intérieur. Bases carrées X/Z inclusives, autel au centre, hauteur libre pour l’autel jusqu’à y+2. Au moins une case d’écart entre rayons augmentés du tampon véhicule. Couleurs nommées Bukkit et identifiants d’équipe distincts. Durées en secondes. Les jours de déblocage peuvent coïncider ou dépasser le dernier jour si un déblocage est volontairement inaccessible.
- `GameConfig` doit être lu avant d’accepter les joueurs. Une erreur de validation doit bloquer le démarrage du match, jamais passer sur des valeurs par défaut. Réglages habituels injectés explicitement : jour 1200 s, capture 90 s.

## Statistiques et transport proposé

`new StatsBook(game, match.roster())` après les modifications d’avant-partie. Sur le thread du match, ne compter que les actions admises, les dégâts effectifs (points de vie) et le temps de présence en jeu, jamais les pauses. Un événement de casse compte un bloc et, si nécessaire, un minerai. `assault(player, true)` compte également un assaut et désigne l’auteur de la seule capture finale. `snapshot(sequence, finished, winnerTeam)` renvoie un JSON cumulatif contenant les lignes de tous les joueurs, y compris les zéros ; égalité ou interruption sans vainqueur : null.

Le protocole suivant est une **proposition à implémenter côté orchestrateur**. `LocalGameApi.send(event, json)` synchrone, hors thread jeu, POST uniquement vers `http://127.0.0.1:30100/v1/games/{gameCode}/{event}`, sans redirection ni proxy. Bearer en en-tête, pas dans le JSON. Événements : ready, started, heartbeat (10 s), stats (60 s et fin), ended, paused. Corps avec gameCode et sequence ; le transport valide cette enveloppe, pas les champs métier des autres événements. Idempotency-Key = gameCode:event:sequence. Ne pas réutiliser les codes ou séquences ; transmettre le même texte en cas de nouvelle tentative. 2xx = réponse admise, sinon exception. Enregistrer durablement les séquences et la file de retransmission ultérieurement ; remplacer les agrégats, ne jamais les additionner lors d’un renvoi.

**Preuves limitées :** tests HTTP avec connexion mémoire simulée uniquement ; ni écouteur HTTP, ni authentification de bout en bout, ni service de production. Ordonnancement, outbox, reprise des snapshots et parcours de jeu complet restent des étapes d’intégration distinctes.

## Restauration des stats depuis une pause

StatsBook.restore(game, rosterEffectif, snapshotNonFinal, secondes, generationCheckpoint, generationConsommee, plusGrandIdReserveOuEmis) reconstruit localement les compteurs d'une partie payante. Rien n'est exposé tant que toutes les entrées ne sont pas validées (identité, schéma, roster exact, types, bornes et statut non final). Refus si la génération a déjà été consommée ou si le plancher durable est antérieur à la séquence du snapshot. Après reprise, snapshotNext alloue un ID supérieur au plancher. Un ID déjà utilisé dans cette instance ne peut être demandé de nouveau que s'il s'agit du dernier et que le JSON est identique. Un ID antérieur à la reprise n'est jamais recréé : conserver les octets originaux pour les retries.

Requiert un registre durable en amont : bail exclusif par partie, génération consommée, réservation persistée AVANT envoi, dernier ID réellement réservé ou émis (et pas seulement reçu), outbox durable pour une retransmission exacte. Aucun de ces services n'est lancé ni implémenté par StatsBook. Les floors d'une ancienne sauvegarde ou fournis par un client ne valent pas preuve.

