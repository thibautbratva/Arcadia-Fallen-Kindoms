# Arcadia FK — lobby et proxy (lot 03, non déployé)

**Périmètre.** Les JAR de `build/` sont des candidats isolés, non installés. Ils ne contiennent ni données de joueurs, ni liste QA, ni informations d'authentification. Aucun processus ne dessert ces routes lors des vérifications. Le proxy est un remplacement candidat de l'ancien ArcadiaProxy et n'est pas à charger à ses côtés. La branche de recette `/fkqa` reste inchangée dans son module d'origine ; elle n'est pas embarquée dans ces deux JAR.

## Comportement prévu

- **ArcadiaLobby** (Paper 26.3, Java 25) : contrôle l'instance de lobby locale (127.0.0.1:30000) et la présence de ArcadiaGuard. Les non-opérateurs entrent en aventure. Le menu `/arcadia` présente Ma partie, File d'attente, Équipe et Mon compte ou Rejoindre. Les clics et glissés ne déplacent pas les objets de cet inventaire. L'état est actualisé toutes les huit secondes et ne sert plus d'invitation au-delà de 15 s. Le statut signale la version à lancer. Une invitation ouvre une commande de proxy : **jamais** un transfert octroyé par le lobby.
- **ArcadiaProxy** (Velocity, Java 25) : exige un joueur authentifié en ligne avant la route. Seules les adresses exactes de lobby, fk-1 et fk-2 sur 127.0.0.1:30000/30001/30002 sont attendues. `/arcjoin fk-1` et `/arcjoin fk-2` passent par le contrôle final de chaque connexion. Une autorisation provenant d'un autre UUID, slot, protocole, ou une indisponibilité de l'API laisse la route fermée. Même durant la requête la connexion reste refusée par défaut. Les refus d'un plugin précédent sont respectés. La liste publique de serveurs affiche un MOTD issu d'un état local rafraîchi toutes les 5 s, repli sur le MOTD initial si l'état date de plus de 15 s. Sur un événement de kick du créneau de jeu, le proxy demande le retour au lobby.
- **Comptes non liés** : le code unique est demandé au service et affiché en privé au joueur, jamais dans le titre d'une GUI ni dans une bannière accessible aux autres. Durée maximale de 10 min. L'interface donne la commande Discord ; la collecte et la validation du code côté Discord ou site ne relèvent pas de ces JAR.

## Contrat local

`LocalGameApi` côté match emploie les POST `/v1/games/{code}/{event}` avec le jeton du match. **Aucun des deux nouveaux plugins n'a besoin de ce jeton.** Ils ne lancent aucun serveur HTTP. Leurs requêtes sortantes ciblent uniquement `http://127.0.0.1:30100`, sans proxy système ni redirection, avec un rôle distinct par processus. Délais : 600 ms connexion, 1 s lecture, 2,3 s pour le résultat ; file locale de travail bornée. Aucun appel réseau dans le thread principal Bukkit. Validation JSON stricte, réponses limitées à 4096 octets.

| Rôle | Méthode et route | Utilisation |
|---|---|---|
| Lobby | GET /v1/lobby/players/{uuid} | linked et game ; partie nulle ou code, version, phase, slot, position et équipe. |
| Lobby | POST /v1/lobby/players/{uuid}/link | Corps vide, Idempotency-Key par session, succès 201, limitation 429 / Retry-After. |
| Proxy | GET /v1/proxy/status | Places libres (0–2) et longueur de file (0–10 000). |
| Proxy | GET /v1/proxy/slots/{slot}/players/{uuid} | Vérification à chaque tentative, y compris les routes directes ; 1.7.10/5, 1.8.9/47, 26.3/777. |

`QUEUED` : position globale si connue, sans destination. `PREPARING` : aucune invitation. `READY` et `RUNNING` : invitation seulement si slot reconnu. `PAUSED` et `ARCHIVING` : aucune invitation.

Par défaut la liaison locale est coupée. Un futur lanceur doit activer explicitement la propriété booléenne `arcadia.edge.enabled` et injecter dans chaque processus **son seul** secret de rôle (`ARCADIA_LOBBY_BEARER` ou `ARCADIA_PROXY_BEARER`). Rien n'a été configuré sur la machine. Ne pas mettre les valeurs dans le dossier, la ligne de commande ou les journaux. Prévoir une séparation des processus et ne jamais propager ces variables aux slots, aux clients ou aux profils de recette.

## Vérification et limites

Lancer `.\Check.ps1`. Utilise les API locales téléchargées par le banc de recette et JDK 25 ; le chemin du cache Paper est dans le script. Les assertions portent sur les états, la file, les refus, les codes, une fixture partagée Node/Java et les événements de la vraie API Velocity avec identité et transport simulés. Le test de refus durant une attente a d'abord échoué ; la route est désormais placée en refus jusqu'au résultat authentifié. Résultat synthétique dans CHECKS.txt.

Ces contrôles ne prouvent pas le rendu du menu en jeu, la rétrocompatibilité des clics, le spawn architectural, la livraison d'un code réel, le réseau authentifié, les transferts via la future API, un retour après arrêt brutal, ni la migration d'une partie. L'ancien banc de partie FK a démontré la route de **recette** et le scoreboard, pas ce nouveau lobby. Cas à tester ensuite dans une recette distincte : port occupé, débit de 3 clients, disparition du slot, changement d'équipe, mauvais client, délai dépassé, code déjà utilisé, indisponibilité du lobby. Aucun changement de production à annuler.
