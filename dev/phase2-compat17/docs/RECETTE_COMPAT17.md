# Recette compatibilité 1.7 : listener Bukkit Panda

**État : compilé et testé sur fixtures. Pas de serveur de jeu ni de bus d'événements lancé par ce module.** Le JAR `build/ArcadiaCompat17-PandaListener.jar` contient la policy et le listener; ne pas le charger comme plugin autonome. Le constructeur `new Legacy17Listener()` doit être enregistré uniquement par l’assembleur du profil explicitement **1.7.10**. Ne pas l’enregistrer en 1.8.9, 26.3 ou lobby multi-version. Le module n’a pas touché à l’assembleur plateforme.

## Commandes de vérification

```powershell
.\Verify.ps1
.\Verify-Via.ps1
.\Verify-Hooks.ps1
```

Le dernier exécute les **48 assertions** sous Java 8 et Java 25 contre les vraies classes d’événements du registre Panda 1.8.8 b227. Les doubles se limitent aux surfaces d’inventaire et d’entités dont les méthodes sont utilisées. Pour le contraste des versions, la fixture appelle la méthode en mode 1.7.10 et ne l’appelle pas en 1.8.9 (comme devra le faire l’assembleur). Elle ne prouve pas l’appel runtime, ni le réenregistrement entre profils. Aucun fichier NBT, monde, filtre réseau ou inventaire réel n’est modifié par ces tests.

## Scénarios observables à jouer

Reprendre la même carte-test neuve et le même setup d’objets dans les deux slots autorisés. Faire une action à la fois, enregistrer le client et le résultat serveur; ne pas utiliser un autre pseudo, ni des paquets forgés.

| Action | Attendu 1.7.10 | Attendu 1.8.9 sans listener |
| --- | --- | --- |
| 9 boules de slime, aperçu puis clic normal et shift-clic | Pas de bloc de slime en sortie, pas d’ingrédient consommé | Aperçu et bloc récoltable |
| Faire apparaître un lapin par la même source contrôlée; laisser apparaître une vache normale | Lapin absent, vache intacte | Lapin et vache présents |
| Faire tomber du mouton cru/cuit en parallèle de laine et nourriture autorisée | Mouton filtré; piles conservées avec quantité/métadonnées et XP inchangés | Drops 1.8 visibles |
| Poser un rail activateur 157, bouton sur mur, puis bouton au sol/plafond | Rail et bouton mural autorisés; orientations 1.8 bloquées | Les trois placements sont natifs |
| Essayer des bottes / livre Depth Strider et un enchantement Protection; mettre du lapin au four ou une patte dans l’alambic | Échantillons 1.8 refusés, pas de transaction d’enchantement, Protection/four normal conservés | Matériaux/enchantements 1.8 natifs |
| Utiliser une potion de saut jetable / un œuf de lapin par clic droit en l’air; ouvrir un coffre avec un objet bloqué en main | Usage de l’objet refusé; notre handler n'interdit pas l’interaction bloc du coffre | Comportement natif |
| Message « Test Arcadia » d’un joueur à l’autre dans le lobby et en jeu, puis éventuel message système prévu du match | Chat inchangé; vérifier lisibilité en vrai client 1.7; pas de title 1.8 attendu | Chat inchangé; titre éventuel selon le système existant |

## Périmètre exact des hooks

Poser (y compris les blocs secondaires d’un multi-place); aperçu et commit du craft; résultat de transaction d’inventaire; spawn d’entités et objets; drops de mort; four, brassage, pêche; usage/clic droit et consommation; transaction d’enchantement. Le contrôle final revalide les **piles existantes et la grille réelle**, jamais les ingrédients wildcard. Les drops conservés restent les mêmes `ItemStack`: pas de perte de NBT par reconstruction. Les enchantements stockés dans les livres sont vérifiés également. Le listener n’enregistre aucun type d’événement de chat.

Restent hors preuve : vraie exécution du bus Bukkit/NMS sur un serveur, génération du terrain/monuments (aucun correctif de générateur ici), blocs et coffres déjà présents, inventaires imbriqués/moddés, transferts automatiques (hopper), conséquences des autres plugins après la priorité HIGHEST, scripts de spawn non relayés par Bukkit et rendu du vrai client legacy. L’événement `FurnaceExtractEvent` ne permet pas d’interdire un extrait déjà effectué; le listener agit en amont et au clic manuel de résultat. L’absence de hook chat ne prouve pas que le chat, le scoreboard ou les titres soient visuellement identiques en 1.7.10.
