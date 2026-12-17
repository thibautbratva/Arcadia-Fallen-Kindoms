# Validation de cartes, profil natif 1.8.8
- Source des graines : phase3-map-catalog/catalog.json ; groupe client 1.8.9.
- Monde local, port 127.0.0.1:35911, aucune utilisation du proxy ni de la production.
- Le scan mesure la part de sol praticable et le dénivelé sur une grille 9×9 autour de chacun des quatre centres x/z ±280, et sur 5×5 au centre. Le score privilégie la base la plus faible ; le nom de la graine ne décrit pas nécessairement le terrain.
- Le générateur prépare seulement le meilleur monde : bordure 1 200 blocs, départ public au centre, quatre secteurs cardinaux reconnaissables en laine, quatre coffres identiques (16 bûches, 8 pains, 2 pousses). La border coupe les secteurs à égale distance sur le plan horizontal.
- Ne pas considérer le prototype comme une partie complète : chemins de sortie des socles, trajets naturels, répartition des minerais et des biomes, réglages d’équipe et jonction d’un vrai client restent à contrôler. Les clients 1.7.10/26.3 n’ont pas été testés sur cette carte.
## Recette
Lancer `powershell -NoProfile -File Run-Validation.ps1` hors de toute autre recette Java sur 141. Le runner arrête uniquement sa propre JVM après 240 s et refuse une base non loopback. Le journal doit contenir 4 lignes CANDIDATE, 4 BASE, 4 SAMPLES et un PASS. Les minerais sont échantillonnés sur 289 colonnes par base, Y 5–48. Ce relevé local ne prouve pas l’équilibre économique à l’échelle de toute la carte.
## Résultat de la recette native (16 décembre 2026)
Lisière, graine 2339247, score 417 contre 142/0/-238. Monde enregistré dans `lisiere`.
Spawn (0,70,0), quatre camps (−280,68,−280), (280,77,−280), (280,90,280), (−280,73,280).
Bordure centrée (0,0), diamètre 1 200 blocs. Quantités des coffres contrôlées par l'API Bukkit après placement.
Les échantillons montrent notamment 2 à 7 blocs de diamant et 178 à 276 colonnes sèches sur 289. Ne pas homologuer comme carte compétitive équilibrée sur ce seul test. Le camp 3 mérite une vérification d'accès et un essai d'équilibrage.
Le journal de recette et les SHA256 des fichiers de terrain constituent les preuves conservées séparément.
Pour essayer une copie du terrain, copier seulement le monde `lisiere` et configurer `level-name=lisiere` sur un profil Panda isolé, sans le plugin de génération et sans pointer la production dessus.
