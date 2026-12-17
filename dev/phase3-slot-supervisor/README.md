# Superviseur de slots FK — Phase 3

**Banc Windows isolé, sans pilote de processus réel.** Seules les copies sous `work` ont été écrites au cours des tests. Aucune JVM, connexion Minecraft, lecture de secret, installation ou commande Git n’a été effectuée. Les fakes ne sont pas un lancement/une récupération en production.

## Cycle et branchement

Le domaine conserve le bail `{slot, code, generation}` et l’ordre des états. Les opérations du worker sont exclusives par slot; une lecture `work(slot)` n’est pas à elle seule une réservation. Ne déclarer un résultat au domaine qu’avec le **même bail** :

| Travail du domaine | Opération de ce module | Preuve avant callback |
| --- | --- | --- |
| PREPARE / PREPARING | `createPlan({root,lease,game,freeMiB,java8Path,nonce,profiles})`, puis `stage(plan)` | Copie neuve et scellée `PREPARED`, puis le domaine peut appeler prepared(lease) |
| START / STARTING | `supervisor.start(plan,proof)` | Le lancement est **réclamé durablement** avant le spawn; STARTING conserve un reçu d’identité, ne vaut pas prêt |
| STARTING → READY | `observe(plan,receipt,{now,process,status,heartbeat})` | Identité du processus + réponse de statut native sur le port local + heartbeat authentifié du plugin émis pour ce bail et cette génération, datant d’au plus 30 s; alors seulement ready(lease) |
| Crash / RECOVERING | `recoveryDecision({now,crashes,checkpoint,ownsExit})`, `checkpointLease(newPlan,metadata)` | Sortie du processus possédé prouvée; troisième crash sur 30 min = perdu. Sans sauvegarde vérifiée, perdu. L’état RECOVERING doit rétablir l’archive vérifiée avant tout nouveau spawn, jamais ouvrir un monde vide sous un ancien ticket |
| Relance du superviseur | `supervisor.adopt(plan,receipt,{status,heartbeat})` | Réadoption dans le **même** bail seulement sur les trois preuves de READY; sinon quarantaine, aucune mise à mort spéculative |
| ARCHIVE / CLEAN | `supervisor.stop(plan,receipt)`, archivage via port dédié, puis `markForCleanup(plan,stopProof)` | Arrêt vérifié + archive vérifiée (par le worker mandaté), puis déplacement de cette seule copie vers quarantaine; archives et dossier source préservés |
 
Un code de sortie, un log « Done », un PID ou un ping pris seuls ne suffisent jamais. Délai de readiness : 180 s. TIMEOUT ne déclenche pas d’arrêt caché ni de refund : le worker appelle explicitement le chemin sûr; le domaine décide archivage, facturation et récupération. QUARANTINED signifie mettre de côté et inspecter, pas libérer ce port/slot.

## Contrats de fichiers, Java et propriétés

- Java 25 pour le backend « mode 1.7.10 » (Panda 1.8.8 + Via), Java 8 pour 1.8.9, Java 25 pour Paper 26.3. Xmx fixes : **2560 / 2560 / 4096 Mio**; garde mémoire avant la planification = heap + 1536 Mio. Recontrôler au dernier moment dans le claim durable (ne pas lancer 2 fois en comptant la même RAM). Les ports sont **127.0.0.1:30001 et :30002**. RCON, Query, moteur de gestion et accès proxy direct non autorisé : le proxy externe garde l’auth en ligne, les backends restent loopback avec whitelist et module ArcadiaGuard.
- `root/templates/fk-base/<version>/` est une source **pré-auditée**, contrôlée par l’opérateur. Fichiers acceptés : server.jar, plugins/*.jar (ArcadiaFK et ArcadiaGuard requis), eula.txt déjà accepté, spigot.yml (Bungee activé), bukkit.yml/paper.yml/config Paper connus. Le module n’écrit pas une acceptation EULA et ne copie jamais un game.json, server.properties ou secret fourni par le template. La vérification Bungee syntaxique ne remplace pas l’essai du garde réel.
- `root/templates/maps/<version>/<id>/` contient directement le monde (`level.dat`, régions, entités, dimensions) ou un `map.json` schema 1 portant id, version, world suivi du seul sous-dossier `<world>`. Refuse une version différente, les liens, fichiers spéciaux et entrées imprévues. Copie volontairement sans ancien playerdata, stats, advancements, verrou, uid ou datapacks. Les templates avancés et sauvegardes de parties (état des joueurs/scoreboard/NBT) demandent une voie dédiée contrôlée, pas cette copie carte neuve.
- Destination exclusive `root/slot-work/<slot>/<code>-g<generation>`. Un fichier de verrou garde l’identité, puis `game.json`, `server.properties`, `whitelist.json` sont créés **en exclusif**. Le roster vérifié exige `profiles=[{uuid,name}]` correspondant exactement aux UUID de game.json. Game config JSON UTF‑8 schema 1 validé sans afficher les valeurs. Le jeton local est transmis en mémoire par l’appelant et écrit dans le game.json de ce slot uniquement, jamais dans l’objet plan sérialisable. Le chemin fixe à un fichier de forwarding de l’opérateur est sur la ligne de commande; le fichier et sa valeur ne sont pas lus ici. Quarantaine privée : exclure les répertoires de slot/archives sensibles des exports et restreindre les ACL Windows.
- Les scellés relient le bail, nonce, digest du game.json et SHA‑256 des entrées critiques (binaire, plugins, configs et whitelist). Le test rejette une édition après copie de server.properties. Les contraintes de chemin supposent des racines **locaux contrôlées**, dont les permissions empêchent une modification concurrente et des reparse points; elles ne constituent pas une défense Windows atomique contre un attaquant qui peut modifier le parent pendant l’opération. Aucune suppression récursive; un échec peut laisser une copie partielle non démarrable, à mettre en quarantaine sous contrôle.

## Ports externes à brancher

`new SlotSupervisor({clock,ownsLease,verifyStage,claimStart,spawn,recordReceipt,inspect,stop,kill,waitExit})` : les ports sont injectés, seuls des fakes sont livrés ici. claimStart vérifie le bail et persiste le nonce atomiquement; recordReceipt persiste le reçu. Le processus doit être lié à une **identité de noyau** (handle/start time exact), et confirmer PID, naissance, nonce présent dans argv, exécutable, répertoire et bind/port effectivement possédé. inspect renvoie null seulement si absence prouvée. stop/kill doivent vérifier l’identité au moment du signal; jamais `kill(pid)` sans cet ancrage. waitExit cible le même processus, pas un PID futur. Avant un stop forcé, le module recoupe identité et bail une deuxième fois. Si une panne arrive entre spawn et reçu journalisé, la réconciliation du claim doit démontrer à qui appartient l’enfant ou mettre en quarantaine.

Restent non implémentés ici : adaptateur Windows réel, leases et journal durable en production, sniff/ownership netstat lié au bon handle, transport de heartbeat authentifié, restauration/ZIP et validation d’intégrité des checkpoints (seules références testées), récupération après reboot et assemblage de templates publiables. Aucun remboursement ou déploiement n’est effectué par ce module.

```powershell
node --test .\test\supervisor.test.mjs
```
## Durcissement revue P1

Le champ `committed:true` d’un reçu émis signifie que recordReceipt a donné son accord durable **et** que le bail a été revalidé avant de restituer STARTING. Un recordReceipt refusé, une exception ou un bail expiré laisse une entrée locale quarantinée; un retry ne promeut pas le reçu en mémoire ni ne crée un autre processus. Le candidat conservé (`committed:false`) ne peut pas produire READY.

Le port `readReceipt(lease)` doit relire la ligne **effectivement commitée** dans le journal durable, ou retourner null. L’adoption compare tous les champs d’identité, recoupe cette relecture et les trois preuves de READY; une identité différente déjà retenue bloque l’adoption, même si les PID sont égaux. Le candidat créé par le superviseur courant peut servir à arrêter **ce seul enfant** avant confirmation d’écriture si son identité reste attestée et son bail courant. Après recréation du superviseur, stop exige une preuve relue dans le journal. Ce module ne fabrique pas un reçu d’un spawn que le journal ne connaît pas.

Le déplacement CLEAN peut être rejoué après une panne survenue entre rename et acquittement du domaine. Le retry vérifie source absente, destination contrôlée et verrou bail/nonce identique en quarantaine. Deux chemins présents, deux absents ou verrou non concordant sont bloquants. ARCHIVE doit toujours être attestée par le worker avant appel, et c’est le domaine qui acquitte CLEAN. Aucune suppression de dossier introduite.

`node --test ./test/supervisor.test.mjs` : 12/12 avec la revue P1 reproduite en rouge puis corrigée. Processus et journal sont simulés; la persistance SQLite et la reprise de son worker sont validées séparément par leur module.
