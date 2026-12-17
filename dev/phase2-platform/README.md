# Arcadia FK • adaptateurs de partie — recette uniquement

Les deux JAR **de recette assemblés** sont dans `proofs/03-equipes/` (empreintes dans `SHA256SUMS`). Les JAR `platform-*/build/libs` sont des **squelettes sans fournisseur**. Le lot précédent sans canal d'équipe est conservé dans `proofs/02-sidebar/`. Les premiers essais sans affichage sont figés dans `proofs/01-match/`. Ne mettre aucun de ces artefacts dans un profil réel.

## Limites d'activation

- Le plugin exige ArcadiaGuard, un game.json ordinaire propre au créneau de jeu et un seul fournisseur de GameBinding. Il s'arrête sur erreur de configuration ou de version. **Le lanceur doit attendre FK_BINDING_READY avant routage**, et retirer le créneau du routage si FK_NOT_READY / FK_BINDING_FAULT : la désactivation du plugin n'arrête pas le serveur. Le banc vérifie ce prérequis, pas l'orchestrateur public.
- `core-spi` fixe la frontière Java 8. Les sources communes `shared` sont recompilées avec l'API PandaSpigot 1.8.8 (classe 52) ou Paper 26.3 build 277 (classe 69). `phase2-rules`, `phase2-config-stats`, journal JSON commun et descripteur de service sont assemblés *uniquement* dans les JAR QA.
- Le serveur fournit UUID, position et événements. Le cœur arbitre les actions. Une seconde de jeu vaut 20 ticks. Contrôles HIGHEST puis comptage MONITOR sur événements non annulés. Couverture : dégâts directs et projectiles avec points de vie finaux, morts, poses y compris multiples, casse, interactions véhicule, portails et téléportations, présence sur autel et départ. Les causes indirectes variées (pièges, potions, TNT sans responsable, etc.) demandent encore une recette. Les commandes `/fk start|pause|resume|stop`, `/fk kick pseudo`, `/fk assign pseudo équipe` sont arbitrées par le cœur ; cibles connectées seulement.
- `Sidebar` utilise une seule barre latérale native par partie, des lignes stables de 16 unités UTF-16 maximum pour les clients anciens et une actualisation des seuls préfixes modifiés. Jour, temps restant, phase et état par équipe (OK / OUT / WIN). Aucun titre plein écran en 1.7. Le mode spectateur natif est remplacé en 1.7 par aventure, vol, masquage et restrictions d'interactions. Restauration des états à la sortie et à l'arrêt.
- `phase2-compat17/src` est compilé avec le JAR legacy. Enregistrement de Legacy17Listener uniquement quand le profil a mode17=true. Cette politique et les événements Bukkit ne modifient pas la génération des mondes.

- **Lot 03** : équipe colorée au-dessus du joueur, nom compact dans la liste des joueurs quand le nom original tient sur 16 caractères avec le préfixe, et commande `/fk team <texte>`. Aucun remplacement du chat global. Seuls les membres non spectateurs de la même équipe sont destinataires. Les commandes peuvent figurer dans le journal d'administration du serveur : ce n'est pas un canal secret vis-à-vis des administrateurs.

## Reproduire sur la 141

Lancer `.\Build.ps1` avec Gradle hors ligne. Les chemins des API locales, de Java 8 et Java 25 sont explicités en tête du script. Dépendances locales déjà présentes nécessaires. Les scénarios utilisent des **copies figées** dont l'empreinte est contrôlée, pas le dernier build automatiquement. Pour une nouvelle livraison de recette, archiver les JAR dans un nouveau dossier et mettre à jour les empreintes des lanceurs après vérification.

Les scripts de recette ci-dessous nécessitent l'autorisation de démarrer des JVM temporaires et l'acceptation préalable de l'EULA correspondante. Séquentiels, jamais simultanés. Profils synthétiques locaux, liste fermée de trois UUID, lecture de la configuration exemple, anti-accès direct ArcadiaGuard et secret éphémère. Vérifications préalables : RAM libre >7 Gio, disque >4 Gio, 127.0.0.1:35861–35863 disponibles. VM Velocity 384 Mio, lobby Paper 768 Mio, créneau Panda 640 Mio ou Paper 768 Mio. Les serveurs peuvent initialiser leurs caches à la première exécution.

```powershell
node .\bots\legacy4.cjs --run-isolated --eula-reviewed 1.7.10
node .\bots\legacy4.cjs --run-isolated --eula-reviewed 1.8.9
node .\bots\modern4.cjs --run-isolated --eula-reviewed 26.3
```

La commande /fkqa appartient au proxy de recette, pas au plugin de partie. Le banc connecte trois clients de protocole sans interface graphique via le lobby, vérifie le transfert au créneau FK, le refus du démarrage par un non-hôte puis l'acceptation hôte. TP de test par la console sur le point d'autel ennemi, 3 secondes par jour, capture en 4 secondes. Il vérifie l'issue côté serveur, les trois messages clients et la présence de chaînes des équipes, du temps et de la phase dans les paquets reçus. Il ne prouve ni le rendu exact, ni la marche à pied, ni les combats. Conserver uniquement les fichiers filtrés proof.json pour le partage, ne pas distribuer les arbres de travail ou journaux complets.

## Retour arrière

Le banc arrête uniquement ses trois sous-processus au retour et consigne leurs codes de sortie. Aucun port public ni déploiement. Pour rejouer une version précédente, reproduire la recette dans un dossier de travail neuf en pointant explicitement sur le lot figé et son empreinte. Le lot 01 ne prend pas en charge l'identifiant API 26.3.build.277-stable. Ne pas substituer ses fichiers à ceux de production.

## Ce qui n'est pas prouvé

Ce banc ne vérifie pas le livre de statistiques upsert côté service, la restauration monde/sauvegarde, l'allocation des serveurs, une saison réelle, le PvP humain, l'antitriche ou l'ensemble des blocages 1.7. La progression PvP/Nether signifie passage d'étape, pas un combat ni un voyage mesuré.

## Recettes précédentes

- 01, 1.8.9-oLjTr6 et 1.7.10-Hf16E1 : première capture et annonce aux deux clients. Ancienne version 26.3-WgSOvh désactivée avant routage car identifiant API inconnu.
- 02, 1.7.10-nfVIwN, 1.8.9-AOANnD et 26.3-wc0Zvk : deux joueurs synthétiques par partie, réception des lignes et du vainqueur. En 1.7.10, la recherche d'entités nommées après apparition d'un lapin et d'une vache ne retrouve que la vache ; même JAR et mêmes commandes sur 1.8.9, les deux sont retrouvés. Le premier essai 1.7.10-hqMWEh correspondait à des coordonnées non chargées, non utilisé pour cette comparaison.
- Depuis 02 : le test répété contre plusieurs versions ne vaut que pour la plateforme compilée et pour les cas décrits. Sous Windows, avertissements OSHI / Perflib dans la télémétrie système de Paper. Le plugin et les parties ont fonctionné malgré ces avertissements, aucune configuration système modifiée.

- 03 : 1.7.10-TXlooK, 1.8.9-oRZdJL, 26.3-bgy6kF. Trois clients par partie, deux alliés et un adversaire. Un message de test unique via /fk team : exactement 1 paquet chez chacun des deux alliés, 0 chez l'adversaire jusqu'à la victoire. Balises [R] et [B] dans la liste des joueurs (56 / 71), [Rouges] et [Bleus] dans les équipes (62 / 111). Spectateur, capture et régression des entités confirmés. Trois JVM de chaque scénario arrêtées avec code 0. La connexion initiale trop rapprochée du 3e client avait échoué et n'a pas servi de preuve ; attente de 4,5 s entre clients dans la recette. Le doublon de configuration bStats du banc moderne a été corrigé avant lancement.
- Exécuter `node Verify-Receipts.cjs` pour revérifier hors ligne les 6 fiches filtrées des lots 02 et 03, empreintes des JAR, suivi des phases, paquets de statut, et assertions négatives sur des copies en mémoire. Ce contrôle ne démarre pas le jeu. Les deux fichiers JAR directement à la racine de proofs sont une copie initiale du lot 01 ; utiliser toujours un répertoire numéroté.

