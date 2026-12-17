# Arcadia FK - inventaire de recette (141)

Depuis ce dossier : node .\verify.mjs --verify-local-evidence. Le code est en lecture seule : aucune JVM, aucun serveur, aucune archive distribuable. Un changement d'octets fera échouer la preuve plutôt que de recalculer une référence supposée fiable.

| Statut | Fichiers | Décision |
|---|---|---|
| Candidats produit, non livrés | dev/phase3-lobby-proxy/build/ArcadiaLobby-0.3.0-dev.jar et ArcadiaProxy-0.3.0-dev.jar | Compilation sans le patch d'identité QA. Ne pas substituer au proxy actuel sans recette distincte avec identité réelle et chaîne de production complète. |
| Socle préexistant | phase1/plugins/arcadia-guard: ArcadiaGuard-Paper-0.1.0.jar et ArcadiaGuard-PandaSpigot-0.1.0.jar | Dépendances locales existantes, pas une nouvelle version ; aucun binaire tiers embarqué par ce dossier. |
| Uniquement recette | dev/phase2-product-build/build-7wq6d1/*-offline-QA.jar, JAR de checkpoint QA, builds e2e/e2e17/e2e26, leurs copies et données | Les builds reproductibles utilisent FkFactory de recette ; les recettes d'intégration utilisent des identités synthétiques et un câblage isolé. Ne jamais installer ces fichiers sur le réseau public. |

Relecture vérifiée : parcours bot lobby/slot/retour/archive et libération du slot en 1.7.10 (35 fichiers), 1.8.9 (37) et 26.3 (68), hashes des JAR réellement lancés et archives. En 26.3, preuve supplémentaire du worker : gel 45 ticks, archive/scellement vérifiés, nouvelle génération, chrono 3602 vers 3603, score/statistiques et inventaire conservés, coffre témoin restauré, rejouage refusé, arrêt propre et ports libérés. Le contenu scellé (état Java et arbre du monde) est relu. Tests de revendication SQLite et sauvegarde WAL synthétiques distincts.

Non démontré : tuplé de livraison complet sans code QA ; chargement, statuts et retour en conditions authentifiées sur les vrais JAR candidats ; reprise durable native 1.7.10 et 1.8.9 ; coupure d'alimentation/supervision persistante et exploitation publique. Le statut des cartes appartient à leur recette dédiée, pas à ce script. Séparer preuves protocolaires ou état logique de tests joués par de vrais clients. Pas de ZIP, publication ni déploiement.