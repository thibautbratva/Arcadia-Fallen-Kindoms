# Arcadia FK — Recette assemblée Phase 3

Sur la machine Windows 141 :

```powershell
cd C:\MinecraftFK\dev\phase3-integration
.\Test.ps1
```

Node 22 local, TypeScript effacé nativement, SQLite embarqué, aucun paquet téléchargé. Pas de JVM, de listener HTTP, de socket de jeu, de déploiement, de port ouvert ni de connexion à des identités, moyens de paiement ou mondes réels.

## Périmètre effectivement exercé

1. Liaison de trois comptes synthétiques via les routes authentifiées : l'hôte et ses deux coéquipiers. Deux comptes au total ne permettent pas de mettre la partie en file. Des vues distinctes alimentent lobby et proxy ; secret, mauvais scope, joueur absent, mauvaise génération et partie hors READY/RUNNING ne donnent pas accès. La fixture JSON versionnée dans ce dossier ne contient que les trois réponses utiles aux consommateurs Java.
2. En SQLite, projection de la file et du slot, roster scellé, journal des événements, séquences et reçus. Une erreur injectée après inscription de l'événement mais avant le reçu annule la transaction entière. L'événement HTTP READY ne débloque pas le slot à lui seul.
3. Enchaînement réel du plan et de la copie de fichiers factices avec validation du whitelist, sceau et réservation du lancement en SQLite. Le processus enfant est un **Node inerte** piloté via IPC (le test ne lance pas la commande Java du plan). Une observation d'identité + statut + heartbeat est nécessaire ; ces preuves sont fournies par le faux adaptateur, pas obtenues d'un jeu. Le superviseur arrête cet enfant identifié, vérifie le code de sortie, demande l'archivage factice et déplace les fichiers du slot en quarantaine avant libération. Le template d'origine reste intact.
4. Si l'hôte ne rejoint pas dans les dix minutes, plus de route (même avant le prochain tick), archivage puis libération, sans intention de débit. Pour un départ payant autorisé, l'intention est durable mais rien n'est débité. Aucun remboursement réel ni temps de partie Minecraft testé.

## Interfaces et garde-fous

- `SqliteRecipeRepository` partage **la même connexion SQLite** que `SqliteStore`. Ne pas appeler les mutations de l'orchestrateur depuis les callbacks du gateway : les notifications actuelles ne sont pas les preuves nécessaires au worker. `prepareConfig` ne garde que roster et durée, pas le jeton du jeu. Adapter le roster effectif après kick/réaffectation avant d'activer les statistiques/fin réelles.
- `RecipeWorker.pump(slot)` : avance les délais, exécute au plus un effet à la fois sur un slot, revérifie le bail avant toute confirmation. En cas d'incertitude d'identité, de relance ou d'absence de preuve de nettoyage, ne libère pas le slot. Les preuves intermédiaires en mémoire ne sont pas automatiquement adoptées après un redémarrage du worker. La réservation et le reçu SQLite évitent une seconde demande de lancement ; construire le journal de reprise/adoption complet est un prérequis avant service.
- `ArcadiaSlotPort` exige une fixture isolée `build/recipe-*`. Le transport et tous les effets enfant sont injectés. Seules les métadonnées SQLite et les fichiers synthétiques sont écrits, puis préservés en quarantaine pour inspection. Les fixtures générées comportent volontairement de faux jetons et de faux jar ; ne jamais les réutiliser ni publier les fichiers produits. Les codes de liaison et réponses d'émission sont stockés en clair dans la recette, à protéger/chiffrer avant un déploiement réel.
- Le stockage de statistiques et les reçus de fin sont **locaux**. Aucun classement, notification, archive intègre de monde réel, serveur authentifié ou ledger n'est raccordé. L'adaptateur doit valider la réservation de ticket en amont et appliquer les intentions avec leur clé d'idempotence.
- Le port moderne public de recette est annoncé avec le protocole 777 ; 1.8.9 vaut 47 et 1.7.10 vaut 5. Ne pas confondre ce dernier avec le protocole natif du backend de compatibilité (47). La recette d'événements Java et Velocity consomme la fixture, sans trafic public.

Avant JVM réelle : approuver une copie séparée, valider manifestes et modèle, préparer un contrôleur de processus avec identité/handle et garde-fous RAM, une vraie preuve de statut et heartbeat (pas un simple log de démarrage), une écoute authentifiée uniquement en loopback et des tests de fermeture/reprise contrôlés. Cette recette ne traite ni la prod, ni l'ouverture de ports.


## Correctifs de résilience et limites

- Les générations sont globalement croissantes entre les deux slots. Une deuxième observation après RECOVERING est vérifiée. En jeu, le worker observe son enfant connu ; si l'identité/la preuve de vie devient incertaine, le routage est suspendu sans signal ni réattribution. Cela dépend d'un worker qui continue à observer : l'expiration autonome d'une attestation en cas de worker hors service reste à compléter.
- Le claim de lancement revérifie l'action START/RECOVER ; un reçu tardif est conservé sans que cela autorise une route. Une réponse de lancement en quarantaine n'est ni promue ni exécutée une deuxième fois.
- Annulation avant copie : il faut prouver absence d'intention durable, de claim et de dossier. Pendant la copie, un plan tardif est conservé pour inspection ; après lancement, seul le reçu de la génération exacte est utilisé pour arrêter. Un dossier partiel ou un résultat ambigu sans preuve est bloqué et n'est jamais écrasé ou libéré automatiquement. Les tests de permutation simulée ne valident pas encore la reconstitution de tous ces cas après arrêt brutal du worker.

## Banc JVM séparé (préparation uniquement)

`node tools\loopback-recipe.mjs --print-fixture` imprime les UUID hors ligne synthétiques et les paramètres, sans ouvrir de port (ce chemin est testé). La commande explicite `--controlled-recipe` est réservée au runner de recette autorisé : il doit passer trois tokens distincts commençant par `SYNTHETIC_` via `FK_RECIPE_LOBBY_TOKEN`, `FK_RECIPE_PROXY_TOKEN`, `FK_RECIPE_GAME_TOKEN` et vérifier immédiatement avant démarrage la RAM/les ports. Le serveur ainsi préparé est épinglé à `127.0.0.1:30100`, filtre les vrais pairs, Host, doublons, redirections et corps >64 Kio. `GET /healthz` sans body et sans credentials retourne seulement 204 (socket préparé + ping SQLite) ou 503. Le statut ne prouve pas une JVM prête.

Le stdin du runner est un canal de commande **hors réseau**, distinct des notifications HTTP. Commandes sur lignes distinctes : `ready` (événement HTTP reçu **et** preuve indépendante du bon serveur), `host-connected` (hôte exact observé sur le slot), `host-start` (commande acceptée et événement), `game-end` (résultat + événement), `archived` et `cleaned` (après arrêt vérifié, validation des fichiers et nettoyage du seul slot), `status`, `close`. Une notification HTTP ne déclenche jamais une de ces mutations. L'écouteur ne peut pas vérifier par lui-même la présence ou l'arrêt ; le runner doit conserver et fournir ses propres preuves, sinon il ne doit pas attester ces commandes. Les transitions du banc sont une instrumentation temporaire synthétique, pas une API admin ni un contrôleur de production. Ne jamais annoncer une validation JVM à partir de stdout seul. Les tests normaux n'appellent pas le mode qui crée un listener.
