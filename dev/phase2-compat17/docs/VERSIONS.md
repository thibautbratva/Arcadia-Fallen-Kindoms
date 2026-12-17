# Versions de jeu — Arcadia FK

## Ce que le joueur lance

| Mode FK | Client officiel attendu | Serveur testé sur la 141 | Java du serveur testé |
| --- | --- | --- | --- |
| 1.7.10 | Java 1.7.10, protocole 5 | PandaSpigot **1.8.8** build 227, ViaVersion 5.13.0 + ViaBackwards 5.13.0 + ViaRewind 4.2.1 | **Java 25** pour cette chaîne Via; Java 8 est l'objectif de l'ancien cahier des charges, pas la recette exécutée |
| 1.8.9 | Java 1.8.9, protocole 47 | PandaSpigot 1.8.8 build 227, protocole natif 47 | **Java 8** (8u503 sur la 141) |
| 26.3 | Java 26.3, protocole 777 | Paper 26.3 build 277 | **Java 25** |

Velocity 4.4.1 + lobby Paper 26.3 tournent sous Java 25. La recette Phase 1 a vérifié par vrais paquets locaux que chaque protocole peut rejoindre le lobby et son bon slot, et qu'une version incompatible est refusée pour le slot. Ces bots sont synthétiques sur boucle locale. Ils ne prouvent ni rendu du vrai client legacy, ni connexion Microsoft publique avec les anciennes versions. La connexion publique et le spawn de Kilyan ont été validés séparément avec un **vrai client 26.3**, uniquement au lobby.

**Phrase prête pour la page 1.7.10 :** « Joue avec Minecraft Java 1.7.10 sur le mode rétro Arcadia : le serveur 1.8.8 utilise ViaRewind et des filtres pour écarter les nouveautés 1.8. Ce n'est pas un serveur 1.7.10 d'origine, et certains affichages ou comportements peuvent différer. »

## Ce que vérifie la politique 1.7

`shop.arcadialife.fk.compat17.Legacy17Policy` est une bibliothèque sans dépendance de jeu, compilée pour Java 8. Elle renvoie ALLOW, BLOCK ou REVIEW pour un identifiant inconnu, une donnée incomplète ou une catégorie non revue. Les fonctions `allows...` n'acceptent que ALLOW. Elle s'applique **uniquement** au mode FK 1.7.10 : ne pas masquer les fonctions 1.8 dans les modes 1.8.9/26.3 et ne pas activer ce filtre sur le lobby multi-version.

| Filtre | Inventaire vérifié ou règle |
| --- | --- |
| **27 ID de blocs entiers** | 165–169 : slime, barrière, trappe en fer, prismarine et lanterne marine. 176–182 : les deux bannières, capteur inversé, grès rouge, escalier et dalles rouge. 183–197 : nouveaux portillons, clôtures et portes en bois. |
| **16 ID d'objets entiers** | 409–416 : éclats et cristaux de prismarine, lapin cru/cuit, ragoût/patte/peau, porte-armure. 423–425 : mouton cru/cuit et bannière. 427–431 : cinq variantes de portes en bois. Les blocs 1.8 sous forme d'objet sont également bloqués. |
| **États des blocs et objets** | Pierre 1:1–6, éponge humide 19:1, boutons 77/143 posés au sol/plafond (0,5,8,13), terre grossière 3:1. Le podzol (3:2) et le sable rouge (12:1) sont conservés. Le rail activateur 157 est conservé : il existe avant 1.8, même si Via le remplace côté affichage 1.7. |
| **Objets spéciaux** | Six potions standard de saut (373 avec 8203, 8235, 8267, 16395, 16427, 16459); œufs 383 de porte-armure, endermite, gardien et lapin (30,67,68,101). Un œuf sans espèce doit être examiné, pas accepté. Depth Strider (8) interdit si le code appelant transmet les enchantements, y compris ceux stockés dans les livres. |
| **Créatures** | Lapin, endermite, gardien/ancien gardien et porte-armure. Rejeter leur identifiant original serveur; ne pas filtrer d'après les entités de remplacement visibles dans le client 1.7. |
| **Génération** | Monument océanique, veines/poches de granite/diorite/andésite et terre grossière. `allowsGeneration(feature,id,data)` contrôle la combinaison; `block(id,data)` établit le résultat pour une palette de chunk ou de structure. Une génération par défaut dont on ne connaît pas la source reste REVIEW. |

Cette liste est vérifiée contre le registre Bukkit **de PandaSpigot 1.8.8 réellement utilisé**, et les clés de réécriture de **ViaRewind 4.2.1** présentes dans son JAR. Elle n'est pas un inventaire exhaustif du serveur Mojang 1.7.10; aucun JAR Mojang 1.7.10 de référence n'a été exécuté ou installé. Les valeurs d'orientation de Via ne suffisent pas à dater chaque bloc; 157 est traité comme un remapping d'affichage, pas comme une nouveauté. La règle 3:1 vise la **terre grossière jouable** de 1.8; elle ne prétend pas préserver la variante interne « dirt sans propagation » de certains mondes 1.7.

## Où brancher les règles et ce qui reste à tester

- **Craft** : au preview et à la validation serveur, inspecter le résultat et les ingrédients **réels** de la grille; les motifs de recette Bukkit à valeur wildcard restent REVIEW. Ajouter une vérification analogue au four, alchimie, enclume, enchantement et échanges. Le moteur ne modifie aucun registre partagé, n'annule rien par lui-même et ne traite pas de NBT opaque. Plus tard, extraire aussi les objets imbriqués (accessoires de créatures, effets custom et inventaires), plutôt que supposer qu'un ID autorisé suffit.
- **Loot/spawn** : `filterLoot` conserve ordre et quantité des piles autorisées; supprimer le mouton cru/cuit de l'animal sans supprimer laine, et filtrer aussi coffre de template, pêche, équipement, oeufs, spawners et production du four au niveau des adaptateurs. Les noms Bukkit/vanilla passent par `entity`. Distinguer annuler un spawn, filtrer ses drops et traiter des entités déjà dans le monde.
- **Génération** : la politique *ne reconfigure pas* les générateurs Panda par elle-même. Choisir un générateur/profil assaini **avant le premier chunk**; désactiver les monuments et remplacer les poches décoratives par du terrain compatible de façon déterministe. Contrôler hors jeu ou au chargement une copie du template avant tout joueur et inspecter cases, NBT (coffres/spawners) et bordures. Ne jamais nettoyer silencieusement les mondes déjà déployés et ne pas déplacer la preuve de génération vers un simple BlockPlaceEvent.
- **Affichage/règles** : titres 1.8 remplacés par chat/scoreboard simple; contrôler manuellement tab, scoreboard, particules, potions, enchantements, enclume et règles/blocs. Les coûts d'enchantement, l'XP, le Lapis, les portes/PI, les infobulles et la génération 1.8 ne deviennent pas magiquement ceux de 1.7; les adaptations demandent des tests propres. Pour les vieux clients, éviter un accueil sous Y0 : ViaBackwards signale que la hauteur moderne n'est pas correctement représentée.
- **Recette runtime requise** : nouveau monde de test 1.7.10, craft autorisé et interdit (dont shift-craft), mouton/laine, lapin/oeuf/monument, mélange bloc interdit ajouté par un template, récompense de coffre, enchantement Depth Strider et connexion 1.8/26.3 sans filtre. Ne qualifier « supprimé en jeu » qu'après validation positive et négative sur de vrais clients.

## Reproduction et références

`./Verify.ps1` compile et exécute la policy sous Java 8 et Java 25, puis lit les classes Material / EntityType / Enchantment du PandaSpigot patché local sans lancer CraftServer. La commande accepte `-PandaJar` si la copie des tests a été déplacée. `./Verify-Via.ps1` lit le tableau JSON du ViaRewind local en lecture seule. Pas de Maven/NPM, pas de serveur et pas de test public. Le JAR de bibliothèque est `build/ArcadiaCompat17.jar` compilé pour Java 8.

Sources techniques : [ViaRewind — projet et protocole](https://github.com/ViaVersion/ViaRewind), [ViaBackwards — projet](https://github.com/ViaVersion/ViaBackwards), [PandaSpigot — source du fork](https://github.com/hpfxd/PandaSpigot). Inventaire exhaustif non revendiqué; la source primaire pour les IDs est le JAR local vérifié, le remapping en production compte séparément.
