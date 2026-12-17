# ArcadiaGuard pour PandaSpigot 1.8.8 (build 227)
 
La garde exige le jeton BungeeGuard de Velocity et une connexion backend depuis 127.0.0.1. Elle vérifie et réécrit le profil transmis par le proxy, sans recopier la propriété bungeeguard-token dans le profil joueur. Le code tourne sous Java 8 et Java 25. Paramètre JVM : -Darcadia.forwarding.file=<chemin absolu vers un fichier non partagé>, 32 à 256 caractères ASCII imprimables sans espace, une fin de ligne LF/CRLF admise. Ne jamais journaliser la valeur ou le handshake.

## Reconstruction hors ligne

Prérequis : JDK 25 de C:\MinecraftFK, JAVA 8 sur le PATH et JAR serveur PandaSpigot patché (pas le JAR de démarrage Paperclip). Celui utilisé pour les essais affiche git-PandaSpigot-227 (6bee673) et SHA256 B1A5906EB249CBD400245671151C6DAB6C4BFF0B8326C994CDCBA3C6502BD5AA.

- PowerShell : .\build-offline.ps1 -PandaJar <jar-patché>. Compile en --release 8 ; lance les contrôles Java 8/25, assemble et contrôle le JAR. Aucune dépendance téléchargée par ce script.
- Projet Gradle : :arcadia-guard:legacy:build -PpandaJar=<jar-patché> sous JDK 25. Le build PowerShell a été exécuté ; commande Gradle legacy non testée dans la copie autonome.

## Tests locaux réalisés sur la 141

35 assertions avec le vrai PlayerHandshakeEvent PandaSpigot, sous Java 8.0_503 et 25.0.5.1. Le fichier build-offline.ps1 reteste également le JAR assemblé. Aucun secret de production.

Deux profils jetables et séquentiels, RAM max 768 Mio, backend sur loopback uniquement :
- mode 1.8.9, Java 8 : PandaSpigot, ArcadiaGuard, Done, status natif protocole 47 sur 127.0.0.1:35787, arrêt propre (code 0).
- mode cible 1.7.10, Java 25 : PandaSpigot, ArcadiaGuard, ViaVersion 5.13.0, ViaBackwards 5.13.0, ViaRewind 4.2.1 ; mappings enregistrés, Done, status natif protocole 47 sur 127.0.0.1:35788, arrêt propre (code 0).
- Script de reproduction : node smoke-local.cjs <jar ArcadiaGuard issu du build>. Il crée des profils jetables, écrit eula=true uniquement dans ces copies et utilise une clef de test jetable. Ne pas l'utiliser hors du périmètre d'une acceptation explicite.

Le ping ne teste pas l'authentification Minecraft, la traduction d'un client 1.7.10 ni le chemin client → proxy → slot. Un backend doit rester lié à 127.0.0.1, le proxy doit authentifier les comptes et aucun autre plugin ne doit modifier l'événement de handshake après la garde. Ne pas publier avant de vérifier le chargement effectif de la garde au démarrage et le refus attendu des connexions sans jeton dans le cadre prévu. Sans garde à l'exécution, le mécanisme legacy natif n'a pas cette vérification.

Source PandaSpigot : https://github.com/hpfxd/PandaSpigot
