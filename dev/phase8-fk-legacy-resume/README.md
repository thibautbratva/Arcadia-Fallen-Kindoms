# Arcadia FK : pause, arrêt et reprise legacy

Dossier de développement isolé sur la 141. Aucun changement dans `servers`, `phase1`, `deploiement`, dans les pare-feu, ni dans les services existants.

## Candidat

`build-worker/ArcadiaFK-Legacy-Resume-worker-candidate.jar` SHA256 `ec13a7c802a137cd9ff6238a0787946fa1660c392cba4d3f17f1553a063dcfbd`. Bytecode Java 8. Le candidat conserve les contrôles d’ArcadiaGuard, le bind sur 127.0.0.1 et l’autorisation explicite du slot.

- Sans `arcadia.checkpoint.enable`, le comportement de la partie standard reste inchangé. Le mode de reprise ne s’active que pour la catégorie que le plugin autorise déjà à mettre en pause (`paid` dans le moteur, simulé sans paiement dans la recette).
- Le superviseur lance une partie neuve avec `arcadia.checkpoint.newGame=true`, une génération, un nonce et un dossier checkpoint neuf. Une reprise exige le digest du marqueur, sa lignée et un nonce de génération différent, jamais le drapeau de partie neuve.
- Le contrôle `fkctl` est réservé à la console locale et requiert le nonce. Il gèle l’horloge, écrit puis relit la pause, demande la sauvegarde native Bukkit et confirme après 45 ticks gelés. Ensuite les commandes joueur restent verrouillées jusqu’à l’arrêt. Un seul identifiant de pause est accepté ; un doublon rejoue uniquement l’accusé.
- Le superviseur attend l’arrêt propre du JVM exact, scelle les trois dimensions et les données joueur en comparant leur manifeste, commute la génération via le registre SQLite, et démarre un nouveau JVM. Le plugin redémarre avec la partie en pause ; seul l’hôte peut la reprendre.
- Les sources d’adaptation sont à côté du candidat : `SlotPlugin.java`, `LegacyMarker.java`, `LegacySeal.java`, `build-worker/LegacyResume.java`. L’adaptateur local du superviseur est dans `verify-worker.mjs`.

## Recette isolée

`node verify-worker.mjs --isolated --eula-reviewed --candidate` depuis ce dossier. Le lanceur reproduit le test avec PandaSpigot 1.8.8, ArcadiaGuard et Velocity, et des profils synthétiques autorisés qui parlent réellement les protocoles Java 47 et 5. ViaVersion/ViaBackwards/ViaRewind sont utilisés uniquement pour la seconde recette. Les JAR historiques et ports libres (30001 et 35972 en boucle locale) sont contrôlés, et le script ne stoppe que ses propres JVM.

Les sorties sont dans un nouveau `worker-proof-*`. Le reçu final est `worker-receipt.json`. Le premier candidat `build/ArcadiaFK-Legacy-Resume-candidate.jar` et la preuve du parcours direct `proof-PJbpLI/receipt.json` sont conservés sans écrasement.

## Limites

Recette de développement avec la vraie machine de transitions FK et transports locaux ; pas de déploiement, de connexion Mojang/humaine, de test sur la vraie Lisière, d’intégration de compte mixte ni de modification des paiements. Ce parcours teste une pause contrôlée avec arrêt propre, pas une coupure JVM au milieu d’une sauvegarde. Une preuve n’autorise pas à elle seule une ouverture publique.
