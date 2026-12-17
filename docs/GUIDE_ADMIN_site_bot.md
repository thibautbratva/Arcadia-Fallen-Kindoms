# Guide d'administration : site, bot Discord et paiements

Ce guide couvre la partie site, bot et paiements d'Arcadia Fallen Kingdoms. Le guide des serveurs de jeu (slots, sauvegardes, orchestrateur) viendra avec la mise en service des serveurs.

## Ouvrir l'administration

1. Connecte-toi au panneau général d'Arcadia (mot de passe + double authentification), comme pour DayZ.
2. Connecte-toi avec ton compte Steam administrateur.
3. Va sur https://arcadialife.shop/minecraft/admin.php.

Le lien « Administration » n'apparaît dans le menu que si ces deux connexions sont actives. Sans activité pendant 2 heures, il faut se reconnecter au panneau.

Sur Discord, les commandes `/fkadmin` sont réservées au rôle staff choisi dans `config.json`.

## Les tâches courantes

| Je veux… | Sur le site (admin.php) | Sur Discord |
|---|---|---|
| Offrir des tickets à un joueur | « Joueurs » → chercher → Offrir (motif obligatoire) | `/fkadmin offrir` (joueur, nombre, motif) |
| Retirer des tickets | « Joueurs » → Retirer (motif obligatoire) | — |
| Créer un code promo | « Codes promo » → laisser le code vide pour qu'il soit généré | `/fkadmin code` |
| Désactiver un code promo | « Codes promo » → Désactiver | — |
| Arrêter une partie (triche, problème) | « Parties en cours » → Arrêt forcé | `/fkadmin stop` (code, raison) |
| Bannir ou débannir un joueur | « Joueurs » → Bannir / Débannir | — |
| Délier un compte Minecraft | « Joueurs » → Délier Minecraft | — |
| Changer le nombre de slots gratuits | « Réglages » | `/fkadmin slots-gratuits 0, 1 ou 2` |
| Changer un prix ou une limite | « Réglages » (pris en compte tout de suite, sans redémarrage) | — |
| Activer, désactiver ou ajouter une map | « Maps » | — |
| Mettre le service en maintenance (bloque créations et lancements) | « Réglages » → Maintenance | — |
| Voir qui a fait quoi | « Journal du staff » (toutes les actions, y compris Discord) | — |

Arrêt forcé d'une partie payante :
- **si elle n'avait pas encore commencé**, le ticket réservé est rendu automatiquement ;
- **si elle avait commencé**, le ticket est consommé. Pour dédommager l'hôte (par exemple pour un arrêt dû à un tricheur adverse), offre-lui un ticket avec un motif clair.

## Paiements et remboursements

- Les paiements passent par Stripe, avec le même compte que les autres boutiques. La liste des 60 derniers est dans « Paiements ».
- Les tickets sont crédités automatiquement quand Stripe confirme le paiement. Un même paiement ne peut pas créditer deux fois.
- **Rembourser un joueur** : fais le remboursement dans le tableau de bord Stripe, comme d'habitude. Le site retire alors tout seul les tickets correspondants, s'ils n'ont pas encore été joués, et prévient le salon staff.
- **Contestation bancaire (litige)** : le salon staff est prévenu à l'ouverture et à la clôture. Réponds au litige depuis Stripe.
- **Remboursement automatique** : il a lieu en ticket, pas en argent, quand une partie payante est perdue à cause d'un problème de serveur (par exemple 3 plantages en 30 minutes). Le joueur reçoit un message privé.
- Les ventes Minecraft apparaissent dans la page URSSAF du panneau, sur la ligne « Minecraft FK ».

## Le bot Discord

### Démarrer, arrêter, redémarrer

Le bot tourne dans la tâche planifiée **« Arcadia FK - Bot Discord »**, qui démarre avec Windows.

- Pour arrêter, démarrer ou redémarrer : Planificateur de tâches → « Arcadia FK - Bot Discord » → clic droit → Arrêter, puis Exécuter.
- Après un plantage, il redémarre tout seul.

Pour installer la tâche (une seule fois, dans un PowerShell ouvert en administrateur) :

```
cd C:\MinecraftFK\discord-bot\scripts
.\installer-tache.ps1               # montre ce qui sera fait, sans rien changer
.\installer-tache.ps1 -Installer    # installe et démarre
.\installer-tache.ps1 -Desinstaller # arrête et supprime
```

### Journaux

Les journaux sont dans `C:\MinecraftFK\discord-bot\logs\bot-AAAA-MM-JJ.log`, un fichier par jour, gardé 14 jours.

| Message dans le journal | Signification | Que faire |
|---|---|---|
| `Bot connecté : …` | tout va bien | — |
| `Fichier de configuration absent` / `Configuration incorrecte` | `config.json` manque ou est incomplet | compléter `config.json` (voir `LISEZMOI.md` du bot) ; le bot réessaie tout seul toutes les 10 min |
| `Connexion à Discord impossible : … invalid token` | le jeton du bot est faux ou a été régénéré | coller le nouveau jeton dans `C:\MinecraftFK\secrets\discord-bot.env` |
| `[notifications] …` ou `[statut] …` une seule fois | le site n'a pas répondu (coupure, maintenance OVH) | rien : le bot réessaie toutes les 5 s, et le message n'est pas répété |
| `Le bot s'est arrêté (code …)` | plantage | redémarré automatiquement ; si ça se répète, m'envoyer le journal du jour |

### Après un changement des commandes

Si une mise à jour ajoute ou modifie des commandes `/fk`, lance une fois :

```
cd C:\MinecraftFK\discord-bot
npm run deploy-commands
```

## Les secrets : où ils sont, comment les changer

| Secret | Où | Si on doit le changer |
|---|---|---|
| Jeton du bot Discord | `C:\MinecraftFK\secrets\discord-bot.env` (`DISCORD_TOKEN`) | régénérer sur le portail Discord, le coller ici, redémarrer la tâche du bot |
| Jeton bot ↔ site | même fichier (`SITE_BOT_TOKEN`) + empreinte en base | me demander : il faut changer les deux en même temps |
| Jeton orchestrateur ↔ site | `C:\MinecraftFK\secrets\site_jeton_orchestrateur.txt` + empreinte en base | me demander |
| Clés Stripe, secret OAuth Discord | `General/tools/secrets.php` sur le site (OVH) | modifier le fichier par FTP |

**Ne jamais coller un jeton ou une clé dans Discord, dans un ticket ou dans un message.** Si cela arrive, régénère le secret tout de suite.

Le dossier `C:\MinecraftFK\secrets` est aujourd'hui lisible par tous les comptes Windows de la machine. Le script `C:\MinecraftFK\deploiement\proteger_secrets.ps1` le réserve à SYSTEM, aux administrateurs et au compte `admin` :
- sans option, il montre seulement ce qu'il changerait ;
- `-Appliquer` applique ces droits ;
- `-Restaurer` revient à l'état d'origine.

## En cas de problème

| Symptôme | Vérifier |
|---|---|
| Le site affiche « Service en maintenance » | « Réglages » → Maintenance est peut-être activée |
| « Connexion Discord » renvoie une erreur | identifiants OAuth Discord dans `secrets.php` ; l'adresse de redirection `https://arcadialife.shop/minecraft/auth/callback.php` doit être déclarée sur le portail Discord |
| Un joueur a payé mais n'a pas de ticket | Stripe → Développeurs → Webhooks : l'événement a-t-il été livré (réponse 200) ? Sinon, le renvoyer depuis Stripe : il ne sera pas crédité deux fois |
| Le statut Discord ne bouge plus | journal du bot ; « En direct » dans l'admin (dernière connexion de la machine de jeu) |
| Les commandes `/fk` n'apparaissent pas | `npm run deploy-commands`, puis vérifier que le bot a bien été invité avec la permission « applications.commands » |
