# Arcadia FK | Moteur des règles (phase 2)

Ce module n'est pas un plugin prêt au déploiement. Aucun serveur requis pour les tests, aucune connexion réseau. Les sources principales n'importent ni Bukkit ni Paper.

## Vérifier sur la machine de développement

Dans ce répertoire, depuis PowerShell :

```powershell
.\Test.ps1
.\Integration.ps1
.\Build.ps1
```

- **Test** : compilation stricte (`--release 8`, avertissements traités comme des erreurs), exécution des cas du moteur sur Java 8 et Java 25, contrôle via javap (major 52).
- **Integration** : tests Java 8/25 de la liaison avec `phase2-platform/core-spi`, `phase2-config-stats`, la configuration fictive `fixtures/game.example.json` et le parseur JSON commun de phase 1. Les profils testés ne sont pas des parties Minecraft réelles.
- **Build** : Gradle hors ligne, vérifications `rulesOnJava8` et `rulesOnJava25`, JAR de bibliothèque dans `build/libs/`. La tâche JUnit `test` est désactivée car les deux vérifications exécutent directement le lanceur Java autonome, sans dépendance de test. La liaison avec les autres modules reste volontairement séparée de la bibliothèque.

## Contrat et arbitrages

- `Match` s'utilise uniquement sur le fil de jeu : un appel à `tick()` par seconde de partie. Seul l'hôte agit sur le cycle. Exclusion et réaffectation avant le départ, avec au moins un membre par équipe au départ. Le serveur doit aussi déconnecter le joueur exclu si nécessaire.
- La première journée commence à zéro seconde. Les autorisations sont cumulatives. Les jours de déblocage peuvent coïncider ; la phase affichée est la dernière débloquée. Une pause payante gèle l'horloge.
- La zone de base est un carré XZ inclusif dans son monde. Dans une base adverse, ni construction ni casse ; seule la pose de TNT explicitement autorisée pendant les assauts fait exception. La marge supplémentaire vaut pour les véhicules. L'autel couvre X/Z ±1 et Y de la base jusqu'à Y+2. Les explosions, conteneurs, projections et autres effets indirects sont à filtrer côté adaptateur.
- Rester sur l'autel pendant la durée configurée élimine l'équipe ciblée. Sortie, déconnexion ou mort annulent la tentative. La liaison compte seulement les secondes complètes observées. Les captures simultanées sont résolues ensemble ; pour une même cible le plus petit UUID dans l'ordre Java gagne la prise. La dernière équipe active gagne, et si aucune ne reste le résultat est nul.
- Barème provisoire : +1 par élimination PvP créditée, +3 par prise de base. À la limite de temps, départage des seules équipes actives ; égalité en tête = vainqueur nul. Une dernière prise au même instant est traitée avant l'échéance. L'arrêt manuel n'attribue pas la victoire.
- `Match.death(..., permanent)` prend en charge l'élimination définitive. Tant que la configuration ne comporte pas de politique de vies, la liaison considère les morts ordinaires comme non définitives. Les prises de base éliminent bien les joueurs.
- `checkpoint()` exporte le jeu payant en pause. `restore(cp)` exige une nouvelle partie payante en attente créée depuis la même configuration validée. Revérifier en amont identité, empreinte de configuration, générations, mondes et statistiques. En cas d'incohérence de l'état logique, le moteur rejette l'ensemble avant mutation. La partie reconstruite reste en pause, sans occupation transitoire : vérifier de nouveau les positions pour éviter les prises fantômes. Le moteur seul n'écrit pas de fichier et ne restaure ni monde ni inventaire.
- Liaison de recette : `integration/src/main/java`, fournisseur `FkFactory`, descripteur ServiceLoader séparé dans `integration/src/qa/resources`. La méthode `snapshot(sequence)` produit les statistiques ; la livraison HTTP n'est pas effectuée par ce module. Le filtrage de contenu 1.7 et l'activation réelle des spectateurs relèvent des adaptateurs.


## Liaison en mémoire et reprise

`FkBinding` fournit le jour, la phase, le temps écoulé et restant, les équipes (identifiant, couleur, nom, score, activité), le vainqueur et le motif de fin. L'affichage réel est de la responsabilité du serveur.

1. Quand la partie payante est en pause, sur le même fil du jeu, lire `FkBinding.checkpoint()` et `FkBinding.snapshot(sequence)`. Stocker ces deux projections ensemble avec le monde et la génération, et conserver tous les identifiants de statistiques émis ou réservés. Pour un renvoi réseau, réutiliser le JSON initial.
2. Côté stockage, vérifier la configuration, les empreintes des fichiers, le monde, le bail de reprise et les générations. Le constructeur Java ne remplace ni cette vérification ni le verrou durable qui doit empêcher la reprise dans deux slots.
3. Appeler `FkFactory.bindPaused(game, legacy, cp, originalSnapshot, generation, consumedGenerationFloor, durableSequenceFloor)`. La liaison refuse le rejeu sous les seuils fournis et les incohérences entre prises, scores, morts et statistiques. Le prochain identifiant de statistiques doit dépasser le seuil durable. La liaison rétablie reste en pause, sans historique de connexion ni présence sur un autel jusqu'au nouveau relevé du serveur.
4. Le test `PauseBindingChecks` simule notamment deux prises de base séparées par une sauvegarde et vérifie que la première prise reste comptée au redémarrage. Cette vérification en mémoire ne prouve pas une reprise réelle de serveur après arrêt.
