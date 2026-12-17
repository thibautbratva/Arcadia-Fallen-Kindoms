# Versions Arcadia FK

- 1.7.10 : PandaSpigot 1.8.8 et passerelle Via ; règles 1.7. Les bots valident l’accès, la capture et le chat. Ce n’est pas un serveur 1.7 natif. La recette Via utilisait Java 25.
- 1.8.9 : PandaSpigot 1.8.8, Java 8. Les bots valident lobby, partie, retour, archivage et slot libéré.
- 26.3 : Paper build 277, Java 25. Connexion humaine vérifiée au lobby ; bots pour la capture et le chat.

Le cœur du plugin cible Java 8. Un lapin de la 1.8 est bloqué en mode 1.7, mais une vache apparaît. Génération, crafts, loot, enchantement et enclume ne sont pas intégralement validés. Pas de titres plein écran en 1.7 ; le spectateur est simulé. Le lobby reste moderne ; le proxy contrôle la version exigée pour chaque partie.

Depuis C:\MinecraftFK, `node .\dev\phase2-platform\Verify-Receipts.cjs` contrôle les preuves phase 2 sans démarrer le jeu. Les fiches les plus récentes se trouvent dans `dev\phase3-lobby-proxy\e2e\receipt-*.json`. Les preuves bots ne valident ni le rendu client ni la production.

## Recettes orchestrees locales du 16 decembre 2026

Trois clients fictifs par version : lobby, refus des accès inattendus, partie jusqu'à la capture, trois retours automatiques au lobby, archive contrôlée et slot libéré. Tous les processus de ces recettes sont arrêtés. Aucun test public, aucune validation visuelle.

| Version | Dossier sous `dev/phase3-lobby-proxy` | Identifiant pour `node verify.cjs` | Fichiers archivés |
|---|---|---|---:|
| 1.7.10 | `e2e17` | `fk-test-XG2Tdb` | 35 |
| 1.8.9 | `e2e` | `fk-test-NvNiYL` | 37 |
| 26.3 | `e2e26` | `fk-test-tUNwkd` | 68 |

Le superviseur a aussi passé 14 tests avec processus Node inertes, dont la reprise après redémarrage et la défaillance d'un slot sans coupure de l'autre. Ce résultat ne remplace ni le test de deux serveurs Minecraft simultanés ni la restauration d'un monde réel.
