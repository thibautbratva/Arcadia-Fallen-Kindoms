# Arcadia FK — contrat local v1 (Phase 3)

Brique indépendante de routage et validation, **sans écoute réseau** : `APIGateway.handle(request)` prend une requête déjà collectée et retourne une réponse in-memory. Elle ne contient ni serveur HTTP, ni client, ni intégration SQLite, ni logique d'allocation de slots, ni installation, ni credentials réels. Elle ne doit pas servir de pont public. Les sources `.mjs` tournent sur Node.js 22 sans paquet externe. `Check.ps1` exécute les fixtures Node natives sans ouvrir de port.

## Entrée et cloisonnement

Requête : `{remoteAddress, method, path, headers, body?:Buffer}`. L'adresse doit venir du vrai pair TCP fourni par un adaptateur local de confiance, jamais d'un champ HTTP, et valoir exactement `127.0.0.1`. Host exact `127.0.0.1:30100`, uniquement chemin origin-form sans query. Pas d'Origin issu du navigateur, pas de headers de transmission/proxy ni de méthode forcée. L'adaptateur doit préserver/vérifier les headers dupliqués avant normalisation Node ; ne pas accepter de forwarding ni de socket public. `body` UTF-8 strict, 64 Kio max., JSON sans clés redondantes ni coercition d'entiers ; borne de profondeur et de nœuds. **Borner aussi body/headers et les délais au niveau transport, avant d'allouer le Buffer.**

Auth : `Authorization: Bearer [A-Za-z0-9_-]{32,128}`. Config de credentials injectée (SHA-256 de tokens aléatoires à forte entropie produit par le gestionnaire de secrets, compare timing-safe), scope obligatoire :
- game : code de partie et génération du bail ; identité validée à chaque requête transmise ;
- lobby : lecture joueur et émission d'un code ;
- proxy : lecture accueil/slots uniquement ;
- identity : consommation uniquement par le backend Discord/site après authentification indépendante ; jamais exposé directement au navigateur ou au client de jeu.

Le token, le code de liaison, les comptes et les headers d'auth ne doivent jamais être journalisés. Aucun résultat n'est cacheable. Les réponses d'erreur sont génériques : 400 entrée, 401 auth, 403 frontière/scope/lease, 404 route, 405 méthode, 409 conflit, 413 volume, 415 type, 429 quota, 503 dépôt indisponible. Aucune stack trace dans la réponse.

## Schémas publics de la frontière locale

| Méthode et route | Autorisation | Réponse |
| --- | --- | --- |
| GET /v1/lobby/players/{uuid} | lobby | 200 `{schema:1,uuid,linked,game:null\|{gameCode,version,stage,slot,queuePosition,team}}` |
| GET /v1/proxy/status | proxy | 200 `{schema:1,freeSlots,queueSize}` |
| GET /v1/proxy/slots/{fk-1 ou fk-2}/players/{uuid} | proxy | 200 `{schema:1,slot,uuid,allowed,version,protocol}` |
| POST /v1/lobby/players/{uuid}/link | lobby | pas de corps ; 201 `{schema:1,uuid,code,expiresAtEpochSeconds}` |
| POST /v1/accounts/link | identity | `{schema:1,code,accountId}` ; 200 `{schema:1,uuid,linked:true}` |
| POST /v1/games/{gameCode}/{ready,heartbeat,started,stats,ended,paused} | game, pour le même code et bail attendu | 204 sans corps |

GET lobby pour UUID inconnu : linked=false, game=null. Aucun roster ou détail d'identité externe n'est retourné. Les UUID sont canoniques minuscules. gameCode `[A-Z0-9]{4,16}`, team `[a-z][a-z0-9_-]{0,15}` ou null. Versions 1.7.10/1.8.9/26.3 ; protocole 5/47 exact pour les deux premières, version moderne fournie par le domaine. Stages `QUEUED/PREPARING/READY/RUNNING/PAUSED/ARCHIVING`. Slot null en QUEUED/PAUSED ; fk-1/fk-2 en READY/RUNNING ; éventuellement renseigné en PREPARING/ARCHIVING sans droit de rejoindre. Queue position null ou 1..10000 si QUEUED ; freeSlots 0..2, queueSize 0..10000. Deny proxy = allowed=false, version=null, protocol=null. Seuls READY/RUNNING peuvent porter un grant fourni par le domaine, avec version et protocole. Les données retournées sont whitelisted, sans attribut interne.

Pour lier un compte, token Bearer lobby distinct ; code de 10 caractères `[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}`, TTL fixé à 600 s. Les deux POST link demandent `Idempotency-Key` opaque `[A-Za-z0-9_-]{16,64}`. L'identifiant de compte est une chaîne Discord de 17–20 chiffres sans zéro initial. Le dépôt fait la liaison 1:1, empêche réutilisation, contrôle les quotas et renvoie le délai en secondes (`Retry-After`). Les POST avec corps JSON demandent `Content-Type: application/json; charset=utf-8` ou `application/json`.

## Événements de partie et idempotence

Compatible avec le transport Java `LocalGameApi`. Événement lifecycle de base : exactement `{gameCode,sequence}`. Dans l'état actuel, ce corps est **une notification** : le domaine ne doit pas l'utiliser comme preuve de présence/éligibilité, résultat valide ou reprise réussie. Les règles d'attribution, pauses, présence, résultats, lag et livraison restent externes. Le dépôt décide en utilisant le bail actif et sa propre machine d'état. Injecter des métadonnées étendues dans une version de schéma revue si nécessaire.

STATS est le snapshot cumulatif Phase 2 StatsBook schéma 1, avec winnerTeam, finished et lignes (UUID, équipe, kills, morts, dégâts, blocs, minerais, temps, assauts, finalCapture, won). La frontière compare **exactement** le roster effectif exposé par le domaine (gérer transferts/kicks puis lier au bail), vérifie bornes, unicité, types et cohérence. Pas de calcul de score au niveau transport. La réconciliation durable d'une fin de partie et de son dernier snapshot reste à faire dans le dépôt transactionnel ; un 204 est un accusé de traitement dans le dépôt injecté, pas une preuve de classement, de sauvegarde du monde ou de règlement d'un ticket.

`Idempotency-Key: gameCode:event:sequence` avec séquence entière JS exacte 0..2^53−1. ACK d'un doublon seulement si même empreinte SHA-256 des **octets originaux**, même portée/génération, après validation du bail. Nouvel ID doit être supérieur au high-water de ce flux (code/événement) ; rejeter une réutilisation avec un corps différent. Garder les séquences et reçus entre rotations et après redémarrage ; jamais réallouer le code public unique d'une ancienne partie. Les leaders/outbox doivent envoyer séquentiellement par flux, conserver les octets et persister la réservation avant envoi ; définir rétention et éventuelle fenêtre d'ACK final sous un bail de sortie validé, pas de réutilisation d'IDs.

## Port d'injection

Le dépôt doit exposer `read(fn)` (projection cohérente, sans mutation) et `transact(fn)` **synchrones**. Un callback qui jette ou une erreur de commit doit tout annuler ; aucun I/O HTTP/email/Discord ou effet hors base dans le callback. Dans une transaction réelle, toute projection, mutation, fenêtre de quotas, reçu idempotent et high-water concerné sont lus/écrits ensemble. N'utiliser qu'un dépôt transactionnel par partie.

- `lobbyView(uuid)`: null ou `{linked,game}`; le domaine mappe `route(account)`/état matchmaking vers le schéma.
- `proxyStatus()`: `{freeSlots,queueSize}`; `proxyView(slot,uuid)`: null/deny ou `{allowed:true,stage,version,protocol}` pour le joueur exact du bail courant.
- `gameLease(gameCode, generation)`: null (pas de droit) ou `{maxSeconds,roster:{[uuid]:team}}`; authentifie côté domaine le lien du bail et du code.
- `acceptGameEvent({gameCode,generation,event,document})`: mutation locale au domaine, dans la transaction ; jamais un effet réseau direct.
- `getReceipt(id)`: null ou reçu immuable de `putReceipt(id,receipt)` ; le reçu contient empreinte, génération et réponse. `highWater(stream)`: −1 absent, sinon entier ; `setHighWater(stream,sequence)`.
- `issueLink({uuid,actor,now,ttlSeconds})` : `{kind:'ok',code,expiresAt}`, `{kind:'conflict'}` ou `{kind:'limited',retryAfter}`.
- `redeemLink({accountId,code,actor,now})` : mêmes types, succès `{kind:'ok',uuid}`. Pour le vrai service, exige CSPRNG, unicité de codes actifs, hachage authentifié avec secret protégé des codes stockés, limitation par compte/client et plafond global, vérification de propriété du compte, TTL et purge des reçus secrets ; jamais de code dans un journal. Tout rejeu d'émission pendant la fenêtre alors que le joueur n'est pas lié exige de pouvoir sécuriser la réponse originale (chiffrement au repos ou politique équivalente).

## Vérification et limites

Recette Node v22.19.0 : 10 scénarios, vérifications forme/accès/lease/validation, émission-liaison-quotas et rejets, rotation de génération, redémarrage du dépôt factice et transaction annulée avant renommage injecté. Le stockage de fixture utilise un temporaire forcé puis un renommage, avec un seul writer ; pas de garantie coupure secteur, de multi-processus, de schéma SQLite réel ni de chiffrement au repos. Les codes y sont déterministes **uniquement pour le test**. Rien ne doit lire ces données de fixture sur un slot de jeu. Aucun HTTP réel, Discord, site, accès externe, annuaire actif ou processus de jeu n'a été testé ou modifié.

## Tests croisés SQLite de recette

Check-Sqlite.ps1 importe les sources d'orchestration et le vrai dépôt SqliteRecipeRepository, sans en recréer de copie et sans écouter sur un port. Deux scénarios créent des bases SQLite jetables dans build : parcours des comptes factices (deux comptes distincts et le troisième joueur exigé pour réserver), scopes, ordre de réservation/démarrage/fin, isolement des mutations et reprise de base. Une connexion SQLite read-only indépendante ne voit aucun effet avant le commit. Un défaut injecté après l'insertion annule événement, high-water et reçu ensemble ; après redémarrage seul le document exact peut être rejoué au même ID. Les événements ready/started/ended sont des notifications : le moteur et non leur simple réception commande les transitions. Les fixtures ne modifient jamais un serveur.

## Revue sans socket du listener de recette

Check-Listener.ps1 importe le listener, APIGateway et le vrai dépôt SQLite avec PassThrough synthétique. Il ne lance pas le script contrôlé ni listen(). Deux scénarios vérifient Host/peer local strict 127.0.0.1:30100, santé GET /healthz sans Bearer (204/503 hors gateway, pas de corps), auth 401 avec challenge Bearer, scopes clients distincts, format lobby et proxy. Les notifications ready, heartbeat, started et ended restent des données enregistrées. Les tests refusent le démarrage sans l’hôte dans le census injecté et la libération sur ended seul.

Le script isolé d’E2E reçoit les attestations du runner par stdin ; ses mots de contrôle seuls ne sont pas une preuve. Avant de valider une recette, garder une trace distincte de l’hôte exact authentifié sur le slot (pas seulement un accès proxy autorisé), du vrai PID/génération, puis de sa sortie vérifiée et de ce qui a réellement été archivé/nettoyé. Si la sortie ou l’identité est inconnue, ne pas libérer ; rester en échec/quarantaine. En production, utiliser le superviseur et ses preuves liées au bail plutôt qu’une commande stdin ou des notifications HTTP.
