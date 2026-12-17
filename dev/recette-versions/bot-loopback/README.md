# Recette Minecraft loopback — machine 141

Banc jetable de protocole; **ne jamais publier le JAR fixture ou son dossier work/**. Proxy sur **127.0.0.1:35861**, lobby Paper **127.0.0.1:35862**, slot fk-1 **127.0.0.1:35863**. Aucun changement de pare-feu, serveur public, production, comptes ou snapshot phase1.

## Résultats du 16/12/2026

| Cible et repère du profil privé | Bonne version | Mauvaise version |
| --- | --- | --- |
| 1.8.9, `1.8.9-MjHQXc`, PandaSpigot 1.8.8/Java 8 | Protocole 47 : login/Play au lobby; /fkqa fk-1; connexion Panda corrélée + paquet changement de scène | Protocole 5 : login au lobby, refus ACL 1.8.9 et aucun transfert |
| 1.7.10, `1.7.10-bSsqPX`, PandaSpigot 1.8.8/Java 25 + trois Via | Protocole 5 : login/Play au lobby; /fkqa fk-1; connexion Panda corrélée + paquet changement de scène | Protocole 47 : login au lobby, refus ACL 1.7.10 et aucun transfert |
| 26.3, `26.3-eO0PMO`, Paper 26.3 dans le lobby et le slot | Protocole 777 : login+CONFIG+JoinGame au lobby; /fkqa fk-1; connexion Paper corrélée, deuxième CONFIG et JoinGame 0x32 | Protocole 47 : login au lobby, refus ACL 26.3 et aucun transfert |

Chaque lancement valide est sorti code 0 et a arrêté ses trois JVM avec code 0. Contrôle final par PID des enfants et écoute TCP des trois ports uniquement. Aucun PID de DayZ/Arma ou ancienne JVM n’a été arrêté. Le premier essai 26.3 `26.3-EeBrqu` est à exclure des PASS : mon bot avait attendu Respawn à tort alors que le serveur avait bien journalisé la jointure; le nouveau JoinGame a été observé au replay.

Ce sont de **vraies trames TCP Minecraft** (login, play, commande, refus ou transfert) avec des identités artificielles. La fixture reprend l'ACL et le routage QA, mais remplace le contrôle Microsoft exclusivement pour ces identités en boucle locale. Les deux backends gardent ArcadiaGuard/BungeeGuard et une whitelist de test; les variantes déployables ne changent pas. **Ne valide pas le login Microsoft legacy, le rendu des clients, les mécaniques de partie, les mouvements ou des versions 26.x autres que 26.3.** Le test public officiel 26.3, avec le vrai client de Kilyan, est indépendant et portait sur le lobby.

## Reproduction, une version à la fois

Depuis ce dossier, PowerShell pour compiler et vérifier la fixture; Node.js pour la recette. Le bot n’utilise aucun paquet npm, aucun compte, ni token de session Microsoft. Minimum 7 Gio RAM libre et 4 Gio disque; ne pas lancer de recette concurrente; EULA déjà acceptée explicitement pour le profil jetable.

```powershell
.\Build-Fixture.ps1
node .\loopback-bot.cjs --self-test
node .\loopback-bot.cjs --check
node .\loopback-bot.cjs --run-isolated --eula-reviewed 1.8.9
# Attendre la sortie du run précédent; vérifier trois exits 0.
node .\loopback-bot.cjs --run-isolated --eula-reviewed 1.7.10
# Attendre la sortie du run précédent; vérifier trois exits 0.
.\modern26\Build-Fixture.ps1
node .\modern26\loopback-bot.cjs --self-test
node .\modern26\loopback-bot.cjs --check
node .\modern26\loopback-bot.cjs --run-isolated --eula-reviewed 26.3
```

Le runner arrête uniquement les processus enfant qu’il crée. Les heap max sont 768+640+384 Mio en legacy, 768+768+384 Mio pour le moderne. Paperclip/Panda peuvent compléter leur dépendance Mojang officielle vérifiée. Le runner 26.3 utilise les identifiants de paquets du registre Velocity local 4.4.1. Les profils privés `work` ne font pas partie des fichiers à livrer.

- Runner legacy testé : SHA-256 `FE3673F218681485E36D155970BEE8554D517AD9E279B83FE29A75D2A2FF7A7C`
- Runner 26.3 testé : SHA-256 `0CA9E0E4D99D98A1A648E56D244C4B515E1F4BC1849A151A21967B2788E6F1E4`
