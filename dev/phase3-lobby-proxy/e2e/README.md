# Recette locale FK 1.8.9 • génération fraîche

Le profil **n’est pas déployable**. L’autorisation concerne les quatre processus isolés du banc, jamais les services publics. Seuls les x3 JAR isolés utilisent la politique de test. L'API HTTP et SQLite est réellement exercée ; le superviseur Windows, les comptes premium, OAuth Discord, la carte métier, la facturation et le réseau public ne le sont pas.

## Relecture sans écoute

Depuis ce dossier, PowerShell :

```powershell
node .\run.cjs --self-test
node .\verify.cjs fk-test-NvNiYL
```

Le premier vérifie trames, profils, seuils et empreintes des trois JAR compilés ; le second relit le reçu, les JAR effectivement injectés et le répertoire d’archive. Ne pas publier `work` ou l’environnement des processus. Seul le fichier `receipt-1.8.9.json` est préparé pour le partage. Les éventuels secrets temporaires y sont interdits, même synthétiques. Le premier test peut requérir la disponibilité de ressources système, dont >7 Gio de mémoire et >4 Gio d'espace.

## Prérequis pour reproduire (autorisation expresse)

Sur 141 uniquement avec les dépendances épinglées locales, les conditions d’usage Minecraft acceptées, hors administration d'instance publique :
1. Vérifier les autres services et les ressources. Aucun démarrage si 30100/35861/35862/35863 est déjà utilisé. Ne jamais arrêter un autre processus pour libérer un port.
2. En cas de reconstruction, `node build.cjs` compile et calcule les empreintes SHA-256 pour les copies JAR dans build/. Examiner toute divergence avant usage. Les sources sont celles du module parent, du socle commun et du lot 03 figé. Aucun déploiement.
3. Seulement pour une recette préalablement autorisée : `node run.cjs --run-isolated --eula-reviewed 1.8.9`. Un autre répertoire, trois nouveaux jetons de rôle synthétiques et un secret éphémère de transfert seront créés. Ne réutiliser ni base ni génération. En cas d'incident, vérifier les PID du seul essai, préserver ses traces et ne pas assimiler une archive partielle à une réussite.

## Chaîne constatée le 16 décembre 2026 (horloge machine)

- Contrôleur en processus Node (192 Mio old-space), SQLite distincte via phase3-integration/tools/loopback-recipe.mjs, 127.0.0.1:30100, santé HTTP 204. Paper 26.3 n°277 + Via (35862, 768 Mio de heap), PandaSpigot 227 (35863, 640 Mio), Velocity 4.4.1-1 (35861, 384 Mio). Garde de transfert et liste blanche. Le proxy QA garantit adresse de boucle locale, quatre noms et UUID hors ligne synthétiques ; le candidat normal conserve l'exigence d'authentification.
- Refus login direct du client ordinaire sans transfert. Hôte utilisant 1.7.10 refusé avec indication 1.8.9 ; invité non lié refusé. Menu /arcadia transmis au client 1.8.9 (ouverture et item Rejoindre ma partie) ; **l'ordre /arcjoin est ensuite envoyé par le bot**. Aucun clic humain ni rendu visuel validé.
- Trois profils déjà liés dans la base de recette reçus dans fk-1 ; ordre non-hôte refusé. 06:09:07, commande hôte acceptée côté client, UUID du donneur vérifié côté slot. Jours de 2 s ; déplacement des trois clients par TP console sur map plate ; capture maintenue à l’autel adverse et victoire observée J5 à 06:09:15. Pas un test complet des déplacements/PvP.
- MatchEvents (couplage de recette seulement) envoie READY, STARTED, snapshot STATS, ENDED dans l'ordre depuis un worker, aucun appel réseau sur le thread Bukkit. Après ACK final, déconnexion backend ciblée qui déclenche la redirection du proxy. Trois transferts vers le lobby sans reconnexion ni intervention à 06:09:18 ; les trois ont à nouveau reçu le message de menu ; tentative de retour vers la partie refusée.
- Les commandes de transition du contrôleur passent par stdin **après** assertions dans le runner, indépendamment des notifications HTTP. Le contrôleur ne dispose pas d’une preuve d’identité forte, il s'agit d'une attestation du banc. Le domaine ne reçoit explicitement la preuve de présence que pour l'hôte. Hôte et adhésions réelles des trois clients vérifiés séparément via logs et flux clients par le runner.
- Après sortie propre de Panda et test de libération du port, trois dossiers monde copiés et vérifiés (37 fichiers, 10 445 060 octets), puis mise à l’écart du répertoire d’instance. Les fichiers d’archive ne sont pas un checkpoint de reprise. Confirmation de fermeture et restitution du bail génération 1. Arrêt des autres services de recette ; 4 retours 0, plus d'écoute sur les 4 ports.

Reste à valider : vraie supervision Windows persistante et atomique (y compris les redémarrages et outbox), restauration joueurs/monde, attestation forte d’identité et génération, deux baux en concurrence, ergonomie d’un client visuel et les autres versions sur **ce circuit intégré**. Les essais phase 2 séparés ne couvrent pas ces garanties.
