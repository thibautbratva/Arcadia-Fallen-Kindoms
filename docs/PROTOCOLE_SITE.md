# Protocole machine de jeu ↔ site (Arcadia FK)

Pour la personne qui branche l'orchestrateur (`dev/phase3-orchestrator`) sur le site.
Le site est la référence pour les comptes, les tickets, les parties et les réglages. La machine de jeu exécute.
Le bot Discord ne parle **qu'au site** (voir la fin du document) : l'orchestrateur n'a pas d'API à exposer au bot.

## Principes

- **Modèle « pull »**, comme DayZ : l'orchestrateur appelle le site toutes les ~5 s. **Aucun port entrant** n'est ouvert sur la machine.
- Adresse : `https://arcadialife.shop/minecraft/api/orch/<action>` (réécrite vers `api/orch.php?action=<action>`).
- Authentification : en-tête `Authorization: Bearer <jeton>`. Le jeton de l'orchestrateur est dans
  `C:\MinecraftFK\secrets\site_jeton_orchestrateur.txt`. Le site ne stocke que son empreinte SHA-256 (table `arcadia_mc_server`, rôle `orchestrateur`).
  Le jeton du bot est refusé ici, et inversement.
- Réponses en JSON. Erreurs : `{"error": "..."}` avec le code HTTP (401 jeton, 400 requête, 405 méthode, 500 serveur).

## 1. `GET /api/orch/sync[?limit=50]`

```json
{
  "schema": 1, "time": 1797500000,
  "actions": [ { "id": 12, "kind": "creer_partie", "payload": { … } } ],
  "settings": { "mc_slots_gratuits": "2", "mc_duree_max_payante_min": "360", "mc_maintenance": "0", … },
  "maps": [ { "id": "lisiere-189", "version": "1.8.9", "gratuite": true } ]
}
```

- Une action est livrée jusqu'à son accusé. Une action prise mais non accusée **60 s** plus tard est relivrée (orchestrateur redémarré) : chaque action doit donc pouvoir être rejouée sans effet en double (clé : `id`).
- `settings` : tous les réglages de l'admin, appliqués sans redémarrage (le webhook staff est retiré).
- Le site lance lui-même ses tâches programmées à chaque `sync` (rappels 15 min avant, lancement des parties programmées, expiration des pauses).

### Types d'action

| kind | payload | À faire |
|---|---|---|
| `creer_partie` | partie complète (ci-dessous) | mettre en file (QUEUED), puis préparer un slot |
| `reprendre` | partie complète | remettre en file une partie en pause (restauration de la sauvegarde) |
| `roster` | partie complète | les joueurs ou les équipes ont changé avant le démarrage |
| `annuler` | `{code, raison}` | annuler une partie pas encore démarrée (file, préparation ou prête) |
| `pause` | `{code}` | sauvegarder la partie en cours et renvoyer les joueurs au lobby (payante uniquement) |
| `abandonner` | `{code[, raison]}` | supprimer la sauvegarde d'une partie en pause (abandon, ou `pause_expiree`) |
| `arreter` | `{code, raison}` | arrêt forcé par le staff d'une partie démarrée |
| `compte_lie` | `{uuid, mc_name, discord_id, source}` | ce joueur Minecraft est maintenant lié (le lobby peut le laisser passer) |
| `compte_delie` | `{uuid}` | liaison retirée par le staff |

Partie complète (`mc_game_payload`) :

```json
{ "schema": 1, "code": "K7M2QX", "version": "1.8.9", "mc_version": "1.8.9", "paid": false, "map": "lisiere-189",
  "options": { "teams": 2, "team_size": 2, "day_minutes": 20, "pvp_day": 2, "nether_day": 3, "assault_day": 4,
               "end_day": 6, "max_minutes": 120, "rules": { "capture_seconds": 90, "base_radius": 15, "bucket_assault": false, … } },
  "players": [ { "uuid": "…", "name": "Pseudo", "team": "rouge", "host": true } ],
  "max_seconds": 7200 }
```

Les identifiants Discord ne sont jamais envoyés à la machine. Les équipes sont `rouge`, `bleu`, `vert`, `jaune`, dans cet ordre.

## 2. `POST /api/orch/ack`

```json
{ "results": [ { "id": 12, "ok": true }, { "id": 13, "ok": false, "message": "Map indisponible" } ] }
```
→ `{"acked": 2}`. Accuser deux fois est sans effet.
Un refus de `creer_partie` annule la partie et rend le ticket. Un refus de `reprendre` la laisse en pause. Dans les deux cas, l'hôte est prévenu sur Discord avec le `message`.

## 3. `POST /api/orch/events`

```json
{ "events": [ { "key": "K7M2QX:state:3", "kind": "game_state", "data": { … } } ] }
```
→ `{"accepted": ["…"], "rejected": [{"key": "…", "error": "…", "retry": true}]}` (100 événements maximum par envoi).

- `key` (3 à 120 caractères `A-Za-z0-9:_.-`) rend l'envoi **idempotent** : renvoyer la même clé avec le même contenu est accepté sans rien refaire. La même clé avec un autre contenu est refusée (conflit). La convention du contrat local `code:événement:séquence` convient.
- `retry: true` : erreur passagère du site, renvoyer plus tard. Sinon l'événement est invalide : le journaliser et ne pas le renvoyer.

| kind | data | Effet sur le site |
|---|---|---|
| `game_state` | `{code, stage, slot?, queue_position?, reason?}` | état de la partie. `stage` ∈ QUEUED, PREPARING, READY, RUNNING, PAUSED, ARCHIVING, FINISHED, CANCELLED, LOST ; `slot` ∈ `fk-1`, `fk-2` |
| `ticket_debit` | `{code}` | partie **réellement démarrée** : débite le ticket réservé (une seule fois, jamais après une libération) |
| `ticket_release` | `{code}` | partie jamais démarrée : rend le ticket réservé |
| `ticket_refund` | `{code, reason}` | incident (règle des 3 crashs en 30 min…) : re-crédite le ticket débité, l'hôte est prévenu |
| `game_stats` | `{code, players:[…]}` | statistiques en cours de partie (facultatif) |
| `game_result` | `{code, winner_team, play_seconds, end_reason?, players:[…]}` | fin de partie : statistiques finales, MVP, résultat sur Discord |
| `link_code` | `{uuid, name, code, expires_at}` | code de liaison donné par le lobby (10 caractères `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, 600 s). Le site n'en garde qu'une empreinte HMAC |
| `live` | `{slots:[{id, state, code?, version?, paid, players, reserved_paid?}], queue:[{code, paid, version}], ram_ok}` | état en direct (statut du site et message de statut Discord). Considéré hors ligne sans nouvel envoi depuis 120 s : en envoyer un toutes les 30 s environ |
| `maps` | `{maps:[{id, nom, version, gratuite, actif, equipes_min, equipes_max, taille, description}]}` | maps validées disponibles. Les choix de l'admin (proposée / gratuite) ne sont pas écrasés |
| `map_download` | `{code, ref}` | partie payante : référence de téléchargement de la map finale |

Ligne de `players` : `{uuid, team, kills, deaths, damage, blocksPlaced, blocksBroken, ores, playSeconds, assaults, finalCapture, won?}`. Les UUID absents de la partie sont ignorés.

Notifications Discord créées automatiquement par le site à partir de ces événements :
- READY : MP « partie prête » à chaque joueur, et création des vocaux d'équipe.
- RUNNING : déplacement des joueurs dans leur vocal.
- QUEUED en position 1 : MP « c'est ton tour » à l'hôte.
- PAUSED et fin de partie : suppression des vocaux.
- `game_result` : résultat publié.

## 4. Côté bot Discord (pour information)

`POST /api/bot.php` avec le jeton du rôle `bot` (`C:\MinecraftFK\secrets\site_jeton_bot.txt`, recopié dans `secrets\discord-bot.env`).
`{"op": "...", "discord_id": "...", "discord_name": "..."}` : mêmes opérations que l'espace joueur du site (`creer`, `rejoindre`, `lancer`, `lier`, `code`…).
Opérations du bot lui-même : `notifications` / `notifications_ack` (relevées toutes les 5 s) et `live` (message de statut).
Les opérations `staff_*` exigent `"staff": true` (le bot a vérifié le rôle Discord avant l'appel).

## Tests

`C:\MinecraftFK\tests\site\` : `test_logique.php` (129 tests), `test_http.php` (54), `test_pages.php` (80), sur une base MariaDB locale de test (port 3307) et un serveur PHP local (127.0.0.1:8099). Rien ne touche la production.
