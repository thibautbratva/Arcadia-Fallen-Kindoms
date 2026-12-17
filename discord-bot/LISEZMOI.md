# Bot Discord Arcadia FK

Node.js 22 (TypeScript exécuté directement par Node) + discord.js 14.28.1.
Le bot ne parle qu'au site (`/minecraft/api/bot.php`, jeton du rôle `bot`). Il n'ouvre aucun port.

## Ce qu'il fait

- `/fk` :
  - `creer` : assistant en 4 étapes (version, gratuite ou payante, map et équipes, déroulement). Les options payantes sont grisées en gratuit, et un bouton mène à l'achat sur le site si tu n'as pas de ticket ;
  - `rejoindre`, `quitter`, `equipe`, `retirer`, `lancer`, `pause`, `reprendre`, `statut`, `annuler`, `file`, `lier`, `profil`, `classement`, `programmer`, `tickets`, `code`.
- `/fkadmin` (rôle staff ou administrateur) : `offrir`, `code`, `slots-gratuits`, `stop`. Chaque action est journalisée par le site.
- **Invitation publique** avec un bouton « Rejoindre » à chaque nouvelle partie.
- **Vocaux temporaires** : une catégorie par partie et un vocal par équipe, réservé à ses membres. Ils sont créés quand le serveur est prêt. Les joueurs déjà en vocal y sont déplacés au démarrage, et tout est supprimé à la pause ou à la fin.
- **Message de statut** mis à jour toutes les 30 s : les 2 serveurs, gratuit ou payant, et la file d'attente. Les codes de partie n'y apparaissent jamais.
- **Résultat de fin de partie** (vainqueur, MVP, meilleurs combattants, durée) avec un lien vers la page de la partie.
- **Messages privés** :
  - partie prête, c'est ton tour, rappel 15 min avant une partie programmée ;
  - ticket remboursé, achat confirmé, tickets offerts, erreur de partie.

## Fichiers

| Fichier | Rôle |
|---|---|
| `config.json` | identifiants non secrets (copie de `config.exemple.json`) |
| `C:\MinecraftFK\secrets\discord-bot.env` | `DISCORD_TOKEN` et `SITE_BOT_TOKEN` (**secrets**, hors du dossier du bot) |
| `data/etat.json` | message de statut et vocaux en cours (pour les retrouver après un redémarrage) |

## Commandes

```
npm run deploy-commands   # enregistre /fk et /fkadmin sur le serveur Discord (après chaque changement de commandes)
npm start                 # lance le bot
npm run typecheck         # vérification des types
npm test                  # tests (l'intégration utilise le site de test local s'il est lancé)
```

## En production

Le bot tourne dans la tâche planifiée **« Arcadia FK - Bot Discord »** (compte SYSTEM, démarrage avec Windows).

- `scripts\installer-tache.ps1` : sans option, montre ce qui sera fait ; `-Installer` installe et démarre ; `-Desinstaller` supprime.
- `scripts\lancer-bot.ps1` : superviseur. Il relance le bot s'il s'arrête : après 5 s, puis un délai qui double jusqu'à 5 min au plus. Il écrit les journaux dans `logs\bot-AAAA-MM-JJ.log` (gardés 14 jours).
- Si la configuration est absente ou si le jeton est refusé, le bot s'arrête avec le code 78. Le superviseur attend alors 10 min avant de réessayer, sans boucle rapide.

Le mode d'emploi complet pour l'admin est dans `C:\MinecraftFK\docs\GUIDE_ADMIN_site_bot.md`.
