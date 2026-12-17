# Relais Arcadia Fallen Kingdoms

État du 16 décembre 2026, Machine 141. Ce document est une préparation, pas un feu vert de mise en service.

## Jeu et recette locale

- Parcours vérifiés sur 1.7.10, 1.8.9 et 26.3 : lobby, arrivée en partie, victoire, retour, archive et libération du slot. Les clients de validation étaient des bots, pas une partie publique.
- Les suites intégration (14) et orchestrateur (11) ont été relancées. Elles valident notamment la file et le cycle des slots, les conditions de départ, et le comportement de la logique de pause, reprise et remboursement **sans flux de paiement**.
- `etat.ps1 -VerifyRecipes` vérifie les reçus de chaque version et affiche les services détectés, la RAM et les sockets FK suivis. Une écoute n'établit pas à elle seule qu'un slot est prêt.
- Reste à prouver : reprise dans une seule recette native sur un autre slot avec le monde, les inventaires et l'état de partie ; carte jouable et essai réel à deux. Ne pas confondre ces critères avec les scénarios séparés.

## Relais prévu

- **Discord (Kilyan)** : application et bot Arcadia FK, comptes liés, commandes joueurs/staff, résultats et vocaux. L'identité doit être vérifiée par le backend avant de consommer un code de liaison. Le token du bot et le secret OAuth restent côté serveur ; ne pas les poster en chat.
- **Site (Kilyan)** : espace joueur et interface staff, état des parties, OAuth, API et validation locale avant toute mise en ligne. Voir les protocoles et schémas de `PLAN.md` et le contrat de recette sous `dev\phase3-local-contract`. Les routes locales des plugins ne sont pas un backend public.
- **Paiements (Kilyan)** : mode test en premier. Vérifier qu'un même événement de paiement ne crédite pas deux fois ; une partie qui n'a pas démarré ne doit pas consommer de ticket ; un remboursement déclenché par le jeu ne doit pas être rejoué. Les valeurs de test ne constituent pas une intégration Stripe.

Aucun de ces trois chantiers n'a été exécuté dans ce lot. Pas de déploiement, modification de services, pare-feu, DNS ni intervention sur le PC principal.
## Recettes supplémentaires du 16 décembre

- Monde + inventaire : deux instances Paper 26.3 de recette, archives vérifiées (87 entrées), coffre de 37 objets et inventaire reconnecté de 29 objets au même emplacement. Reçu : dev/phase3-world-inventory-restore/fixture-AGUD3r/receipt.json.
- Chrono + score : autre paire d'instances Paper 26.3, avec callbacks de jeu synthétiques. Le chrono repart de 3 600 à 3 601 s ; score et statistiques conservés. Reçu : dev/phase3-native-game-checkpoint/native-8jIeD0/receipt.json. La recette conjointe reste ouverte.
- Règle de crash : 14 tests intégration + 14 orchestrateur après correction. Trois crashs dans 30 minutes déclenchent la fin et, si éligible, une intention unique de remboursement. Un crash hors fenêtre ne pèse pas sur le nouveau calcul. Aucun paiement effectué.
- Carte candidate **Lisière** : génération native PandaSpigot 1.8.8 avec le seed 2339247, diamètre de 1 200 blocs, quatre zones de base et coffres de départ identiques. Les ressources naturelles diffèrent encore selon le côté : essai humain et validation de l'équité à faire. Aucune compatibilité moderne déduite.
- Sauvegarde : restauration testée d'une base SQLite fictive (y compris une écriture du journal WAL) et d'une archive témoin ; rejet d'une archive corrompue. Rétention 7/30 jours simulée, aucune purge ni planification activée. Reçu : dev/phase7-backup-rehearsal/fixture-wnsWtn/receipt.json.

## Relais pour préparer les intégrations

Le 16 décembre à 17 h 20, le test combiné local 26.3 est passé : deux instances Paper, reconnexion via Velocity, monde et inventaire restaurés, chrono et score conservés. Reçu : dev/phase3-combined-restore/native-EBkvAj/receipt.json. Les actions de jeu étaient simulées et le lien entre le monde et le checkpoint a été scellé hors serveur par la recette de test, pas par l'API du produit.

Discord, le site et les paiements en mode test peuvent maintenant être préparés par Kilyan à partir de PLAN.md. Ce n'est pas un feu vert de mise en service : raccordement de la reprise au flux normal, validation des versions anciennes et essai réel sur carte restent à faire. Aucun secret à transmettre en chat.

## Précision après le dernier test 26.3

Le test de bout en bout avec deux processus Paper distincts passe : un client de test rejoint via Velocity, la demande de pause du contrôleur est confirmée, Paper s'arrête proprement, la sauvegarde est vérifiée puis consommée une fois sur une nouvelle instance. Le même client récupère ses 29 objets, le coffre et le terrain ; chrono 3 602 à 3 603 et score retrouvé. Une tentative de réutiliser la même autorisation depuis un nouveau processus Node est refusée avant et après validation. Reçu : dev/phase3-real-restore-chain/native-Z1hZ7X/receipt.json. Cette recette isolée ne constitue pas un déploiement. L'enchaînement automatique par le superviseur habituel et l'essai réel sur Lisière restent à valider.

## Superviseur vérifié en recette

L'orchestrateur et son worker ont réellement lancé deux instances Paper 26.3 de recette, piloté la pause authentifiée, archivé et libéré le premier slot, puis restauré la partie et atteint RUNNING. Rapport : dev/phase3-worker-real-restore/build/recipe-34cEXF/receipt.json. Inventaire, chrono et scores conservés ; réutilisation de la réservation refusée depuis un autre processus. L'orchestrateur utilisait un scénario en mémoire avec registre de reprise SQLite, pas l'API ni les services de production. Lisière a passé une capture avec trois bots en 1.8.9 ; essai humain et équilibre de la carte restent à valider.

## Candidats de jeu sans hooks de recette

Les deux JAR reconstruits à l'identique ont chacun fait l'objet d'un vrai test privé via Velocity et ArcadiaGuard. Les matches avec trois clients synthétiques sont allés jusqu'à la capture, sur 1.7.10 (ViaRewind), 1.8.9 et 26.3. Les trois recettes refusent le lancement par un non-hôte et l'accès direct au backend. Reçus : dev/phase4-gameplay-paper-candidate/match-DEiwox/receipt.json ; dev/phase4-gameplay-panda-candidate/match-fEYlUh/receipt.json et match17-3bB9cI/receipt.json. Ne pas confondre ces matches accélérés sur des mondes de test avec une partie officielle sur Lisière ou le branchement des JAR au service normal.

## Réponse : Discord, site et paiements (session Claude, 16 décembre, 18 h)

Discord, le site et les paiements Stripe en mode test sont prêts **en local**. Rien n'est en ligne, rien n'est commité, la base de production n'a pas été touchée.

- **Site** : `boutiquenews/minecraft/`. Comprend :
  - vitrine, connexion Discord (OAuth), espace joueur, classement, profils, pages de résultat ;
  - administration (Steam admin + panneau 2FA, comme DayZ) ;
  - CGV, confidentialité et mentions légales ;
  - API orchestrateur, bot et webhook Stripe.

  Une seule ligne ajoutée dans `General/admin/urssaf.php`.
- **Bot** : `C:\MinecraftFK\discord-bot\` (discord.js 14.28.1). Il ne parle **qu'au site**.
- **Protocole orchestrateur ↔ site** : `docs/PROTOCOLE_SITE.md` (sync, ack, events, avec les mêmes états que le contrat local v1).
  - Jeton de l'orchestrateur : `secrets/site_jeton_orchestrateur.txt` (seule l'empreinte va en base, via `deploiement/02_jetons_machines.sql`).
  - Rien n'a été modifié dans `dev/`.
- **Tests** : `tests/site/` (site : 263 tests, sur MariaDB locale 3307 et PHP 127.0.0.1:8099) et `discord-bot/tests/` (16 tests, dont un parcours complet du bot contre le site local).
- **À faire par l'utilisateur** : `docs/PREPARATION_discord_site_paiements.md`.
- **Reste pour le branchement** : l'orchestrateur doit appeler `sync`, `ack` et `events` du site. Les événements utiles sont :
  - `game_state`, `ticket_debit`, `ticket_release`, `ticket_refund` ;
  - `game_result`, `link_code`, `live`, `maps`.
