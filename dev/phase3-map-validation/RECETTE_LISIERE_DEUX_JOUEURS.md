# Lisière — première recette FK à deux
**Carte candidate, pas la production.** Aucun serveur de jeu public à rejoindre pour l’instant. Cette recette se lance seulement après préparation d’une copie privée contrôlée.

- Carte Lisière, graine 2339247, terrain natif 1.8.8 (premier essai client prévu : Java 1.8.9).
- Départ public : **0, 70, 0**. Bordure : de **−600 à +600** sur X et Z.
- Camps : 1 rouge **−280,68,−280** ; 2 bleu **280,77,−280** ; 3 vert **280,90,280** ; 4 jaune **−280,73,280**.
- Chaque coffre contient **16 bûches, 8 pains, 2 pousses**. Plusieurs zones sèches et minerais ont été mesurés, mais pas des trajets ni un équilibre compétitif.

## À deux, dans la copie privée
1. Prenez les camps 2 et 3. Depuis le départ, marchez chacun jusqu’au coffre, sortez du socle et revenez au centre. Chronométrez les deux trajets ; notez saut forcé, nage, détour, chute, coffre inaccessible ou dégâts. Refaites en échangeant les camps. Pas d’obstacle bloquant ni d’écart reproductible important.
2. Comparez les coffres avant de prélever quoi que ce soit. Partez 5 minutes à la recherche de bois, pierre et fer dans chaque secteur, puis échangez. Notez le temps du premier bois/fer et les quantités ; si un côté gagne systématiquement, ne validez pas encore. Le scan local a trouvé **2 à 7** minerais de diamant selon le camp : ne présumez pas que tout se vaut.
3. Quand le plugin FK est raccordé au terrain, essayez de casser/poser un bloc interdit avant le début, puis de prendre l’objectif en phase autorisée. La protection doit bloquer hors phase, le propriétaire doit conserver ses actions prévues et la capture doit être comptée une seule fois, au bon camp. Contrôlez aussi qu’un joueur non assigné ne peut pas capturer. Sans plugin et phases, cette étape est **non testable**, pas validée.
4. Rapportez position et résultat observable pour chaque souci. Ce test local à deux ne remplace ni la recette à quatre camps ni une validation multi-version.

## Préparation technique (sans déploiement)
- Figer le dossier monde candidat `lisiere` et ses empreintes ; copier `level.dat` et `region/*.mca` dans une **nouvelle** copie locale. Ne pas importer le JAR FKMap : il génère et arrête le JVM. Ne pas copier un `session.lock` actif.
- La recette de copie existante utilise `dev/phase3-integration/build/recipe-*/templates/maps/1.8.9/vallee` avec des fichiers factices et un enfant Node inerte. Pour l’intégration réelle future, fournir une copie distincte sous `templates/maps/1.8.9/lisiere` dans une recette jetable, référencer l’identifiant/version explicitement, configurer le niveau attendu par le slot et vérifier l’intégrité du monde. Ne pas remplacer la fixture Vallée ni activer la carte dans le catalogue tant qu’elle n’est pas approuvée.
- Mapper les équipes et leurs destinations dans le plugin FK, puis vérifier phases, protections et captures avec un serveur natif sur profil distinct. L’orchestrateur de la recette exige **trois comptes au total** (hôte + deux joueurs) pour mettre en file ; à deux, utiliser uniquement une recette dédiée de carte, ou attendre un troisième pour parcourir le flux complet. Aucune règle de production à modifier pour tester.
## Recette protocole 47 sur la copie (16 décembre)
Le démarrage natif place parfois le premier joueur à Y=-1 malgré un SpawnY correct enregistré. Cette situation a été reproduite avec et sans rétention des chunks. Le compagnon local FKSpawn-QA, pour les nouveaux joueurs sur Lisière uniquement, vérifie le socle et fixe le spawn à (0.5,70,0.5) avant la jointure.
Avec ce compagnon et ArcadiaFK/Guard, les trois clients synthétiques de protocole 47 ont joint à cette position, vu le tableau de bord et reçu la victoire rouge par capture du camp bleu en Assaut. Hôte autorisé, autre joueur refusé pour lancer, bleu en spectateur. Pour exercer la capture, deux bots ont été positionnés via console : pas de preuve de trajet à pied ou de protection bloc en situation réelle. Trois sorties JVM code 0, carte source SHA256 inchangée, pas de service actif.
Voir Lisiere-Panda-Recette.log et Lisiere-Clients-Recette.json. Le compagnon de QA ne constitue pas un correctif produit général ; raccorder un spawn issu de la configuration de la carte, vérifier les anciens joueurs/reconnexions et retester en client officiel avant adoption.
