# Arcadia FK — Orchestrateur de recette (phase 3)

Module TypeScript sans serveur, port, launcher ou paiement. Les tests emploient uniquement le Node 22.19.0 déjà présent sur la machine de développement. Ils lisent les types via l'effacement natif des annotations et ne constituent pas une vérification par `tsc`.

```powershell
cd C:\MinecraftFK\dev\phase3-orchestrator
.\Test.ps1
```

## Décisions du domaine

- Deux slots indépendants de la version, réservés atomiquement. File FIFO au sein de chaque classe, payant devant gratuit. Le quota 0–2 s'applique aux nouvelles entrées sans couper les slots en cours.
- Le roster contient l'hôte et au moins deux autres comptes liés. Un compte ne peut occuper deux rosters en file ou actifs ; une partie en pause n'est pas active et vérifie toute l'admission avant de revenir en file. La liaison d'identité est injectée et doit provenir d'une source de confiance.
- L'hôte doit rejoindre dans les dix minutes après READY. Tant qu'il reste présent, le délai maximum READY est réglable (30 min par défaut) pour éviter de tenir le slot indéfiniment, sans débit. Le temps de jeu plafonne par défaut à 2 h gratuites / 6 h payantes cumulées. Temps et délais injectés et bornés, monotones en cas de recul de l'horloge.
- À zéro joueur pendant dix minutes, une partie gratuite entre en archivage ; une payante demande un checkpoint avant archivage. Les pauses expirent après 30 jours par défaut. Le stockage physique du checkpoint, le contrôle d'intégrité et la rétention sur disque restent le rôle du superviseur.
- Reprise sur checkpoint confirmé, avec budget de tentatives et nouvelle génération côté slot. La durée comptée ne recule pas au redémarrage. En cas d'échec définitif d'une partie payante démarrée, intention de remboursement unique après le débit. Il ne s'agit pas d'une écriture de ticket : l'adaptateur doit valider/réserver l'entitlement en amont et appliquer les intentions transactionnellement avec la même clé idempotente `GAME:debit` / `GAME:refund`. Aucun paiement réel par ce module.

## Ports à raccorder

- `Orchestrator.book({code,host,players,paid,version,map,durationMs})` (comptes authentifiés, version et map autorisées par le service) ; `route(uuid)` retourne uniquement la destination du joueur lié et les données de routage de sa partie lorsqu'elle est prête ou en jeu. `game(code)`, `snapshot()`, `lease(slot)` et `work(slot)` sont des vues **internes**, pas des réponses publiques. Ne pas exposer UUID, traces et données de facturation via le lobby, le proxy ou le site public.
- Toutes les transitions critiques sont mises à jour dans une transaction. L'intégrateur appelle `tick()` même sans requête et avant la lecture de tâches. Il est responsable de l'authentification des acteurs et des événements (appels internes, pas de paramètres transmis par un client sans validation). Le roster physique doit être revalidé par `syncPresence(lease, uuids)` après adoption du processus, ainsi qu'à intervalle régulier ; `join` / `leave` sont des raccourcis pour un seul flux de serveur fiable.
- Le superviseur obtient `work(slot)` avec `{lease:{code,slot,generation},action,version,map,checkpoint}`. Préparer puis confirmer `prepared` ; lancer puis `ready` uniquement après test de disponibilité du bon processus. `RECOVER` utilise le checkpoint de confiance et confirme `recovered` ; une panne vérifiée appelle `crash`. Les confirmations périmées ne peuvent pas changer un slot réutilisé. Le travail de l'hôte utilise `start`, `pause`, `finish` et les réservations via `cancel` / `resume`.
- `CHECKPOINT` émet `checkpointed(lease,id)` après persistance ; le checkpoint automatique en jeu peut être annoncé avec `recordCheckpoint`. `ARCHIVE` confirme `archived` seulement après arrêt du processus vérifié et finalisation de l'archive ; `CLEAN` confirme `cleaned` après nettoyage sécurisé. Un slot reste bloqué si l'archivage ou le nettoyage n'est pas confirmé.
- `work()` n'est pas un verrou de worker : utiliser un superviseur unique ou un bail physique indépendant, revérifier la génération avant chaque effet, et rendre chaque effet rejouable. Les requêtes HTTP de statistiques, la rotation des logs, l'adoption des processus, la surveillance RAM et les notifications ne sont pas incluses dans ce module.

## Stockage local

`MemoryStore` sert uniquement aux tests purs. `SqliteStore` conserve un document d'état borné (16 Mio de caractères au maximum, sans payload de stats ni secret) dans une ligne SQLite. Il utilise un ordre durable, `BEGIN IMMEDIATE`, rollback et synchronisation FULL ; un changement de version de schéma inconnu est refusé. Deux connexions et un autre processus Node relisent le même état validé. Ce format simple n'est pas dimensionné pour un historique illimité ; prévoir rétention et projections privées normalisées avant service public. Vérifier périodiquement les sauvegardes et réduire la taille en préservant les clés d'idempotence.
 
Le port SQL n'exige que `exec` / `prepare` / `get` / `run` et accepte la structure des pilotes `node:sqlite` et `better-sqlite3`. **Seul `node:sqlite` a été exécuté** : la dépendance native demandée et `tsc` n'étaient pas disponibles, rien installé. Pour le serveur final : épingler/valider le pilote et le lockfile, relancer les mêmes cas et une vraie recette processus sur les trois profils avant activation. Aucune base existante n'a été ouverte par les tests.

Recovery: the default terminates on the third verified crash within a rolling 30-minute window. An incident exactly 30 minutes old no longer counts. Recent recovery times persist in SQLite alongside the historical count. A recovery still requires a verified checkpoint; the refund is an intention, not a payment.
