# Arcadia Fallen Kingdoms — Phase 1, socle de test

Ce dossier rassemble le travail vérifié sur Machine 141, sans remplacer le projet initial. Il ne contient pas les profils actifs, mondes de test, journaux de joueurs ni secrets. Java et les JAR éditeurs restent dans `C:\MinecraftFK\runtime` et `C:\MinecraftFK\downloads`.

## Vérifié le 16 décembre 2026
- Build Gradle intégré et 52 vérifications proxy/Paper ; 71 contrôles communs exécutés sous Java 8 et Java 25. Tests d'interopérabilité réalisés avec l'encodeur du vrai JAR Velocity.
- Démarrage local de Velocity et Paper 26.3, réponse aux requêtes de statut et arrêt des instances de test.
- Deux démarrages PandaSpigot 227 isolés : profil 1.8.9 sous Java 8, profil 1.7.10 sous Java 25 avec les trois Via activés. 35 contrôles sur le vrai PlayerHandshakeEvent sous les deux Java. Aucun vrai client legacy connecté ; un statut natif 47 ne valide pas 1.7.10.
- Connexion réelle Java 26.3 depuis le PC du propriétaire, via Velocity et garde authentifiée. Le monde de test plat plaçait le joueur dans la terre même après setworldspawn. Le monde normal neuf a permis une jointure à Y=72 et le joueur a confirmé que le résultat est bon.
- Seul TCP 25565 pour Velocity est autorisé publiquement ; Paper et les slots restent locaux. Le banc de test public se ferme automatiquement au bout de dix minutes ; la règle de port reste.

## Rejouer
- `powershell -File tests\Verify.ps1` : compile les modules modernes puis teste le socle hors serveur.
- `node tests\smoke.cjs --isolated-eula-reviewed` : lobby et proxy en boucle locale, sans connexion joueur.
- `node tests\login-public-normal-world-root-test.cjs --run-public-login --isolated-eula-reviewed <pseudoJava>` : seulement pour un joueur explicitement autorisé et pour une fenêtre active de test. Vérifie le profil auprès de Minecraft, liste d'accès nominative, terrain normal, ports protégés et arrêt automatique. Ne laisse pas de service ouvert en permanence.
- `node tools\legacy\legacy-plan.cjs --selftest` : matrice version/slot sans exécution.
- La garde legacy se recompile via `plugins\arcadia-guard\legacy\build-offline.ps1 -PandaJar <jarPandaSpigotPache>`. Voir `docs\RECETTE_LEGACY.md`. Le serveur PandaSpigot patché est un cache local, pas un livrable à redistribuer.

## Hors périmètre de cette livraison
Pas encore de vraie partie FK, de liaison Discord, de boutique, de transfert vers un slot ou de validation client legacy. Les 2 parties simultanées restent à tester sous charge. Aucun déploiement public durable de jeu ou changement DayZ.

