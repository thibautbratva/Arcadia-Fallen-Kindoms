# Arcadia FK : catalogue de cartes Minecraft
Inventaire du 16 décembre 2026, Machine 141. Aucun monde téléchargé, généré ou activé lors de cet inventaire.

| Client | Cartes de départ validées dans templates/maps | Minimum |
| --- | ---: | ---: |
| 1.7.10 | 0 | 4 |
| 1.8.9 | 0 | 4 |
| 26.3 | 0 | 4 |

Le dossier templates est vide. Les mondes de dev sont des essais ou des copies de travail, pas des cartes livrées. Les deux map.json repérés dans dev sont des fixtures de test du superviseur 1.8.9. Ne pas les promouvoir ni copier les sauvegardes des joueurs.

## Candidate Lisière (1.8.9)

Générée le 16 décembre dans dev/phase3-map-validation/lisiere sur PandaSpigot 1.8.8 (graine 2339247). C'est la meilleure des quatre graines dans le relevé terrain de cette recette. Bordure de 1 200 blocs, centre (0,0), spawn (0,70,0), quatre camps et coffres identiques contrôlés. Les écarts de ressources naturelles restent à valider à deux ; les mesures ne suffisent pas à certifier l'équité. Voir dev/phase3-map-validation/RECETTE_LISIERE_DEUX_JOUEURS.md. Le monde est conservé dans dev et ne compte pas comme carte validée ; rien n'a été activé dans templates/maps.

## Critères de préparation

- Utiliser templates/maps/<version>/<id>/map.json avec un seul dossier frère nommé selon world. Le chargeur de recette (dev/phase3-slot-supervisor/src/stage.mjs) compare schema=1, id, version et world et vérifie level.dat. Ces contrôles ne valident pas le terrain ni les positions. Dans cette organisation, aucun autre fichier au niveau du manifeste.
- Prévoir dans la description : nom, version, seed explicite, moteur/générateur et build, taille, nombre d’équipes supporté, coordonnées XYZ et rayon de chaque base, bordure, accès gratuit ou réservé. Documenter la provenance et les éventuelles licences tierces compatibles avec l’usage commercial dans LICENCES.md.
- Ne pas réutiliser un monde moderne sur un ancien moteur. Le profil 1.7.10 via Via sur Panda 1.8.8 ne prouve pas une génération native 1.7 : valider aussi matériaux et interactions.
- Sur copie vierge, contrôler sol stable, hauteur libre, absence de lave, suffocation et chute au spawn, accès aux ressources, séparation des bases et marge véhicules dans la bordure. Tester chaque équipe puis redémarrer et vérifier les coordonnées.
- Vérifier le manifeste et les empreintes des fichiers avant et après copie, rejeter les jonctions et chemins détournés, ne pas intégrer de données de joueurs. Enregistrer les résultats avant de compter une carte comme validée.