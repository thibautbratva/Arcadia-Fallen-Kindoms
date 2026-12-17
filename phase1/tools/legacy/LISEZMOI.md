# Modèles FK legacy — reprise Machine 141
Le plan est déterministe et sans effets de bord. Il ne lance rien et ne crée aucun fichier server.properties de production.

`node legacy-plan.cjs --selftest` vérifie les quatre couples version/slot ainsi que la présence et l'en-tête des JAR. `node legacy-plan.cjs fk-1 1.7.10` affiche un plan exploitable par une future orchestration.

Backend PandaSpigot 1.8.8 dans les deux cas, build local 227 ; 1.8.9 utilise Java 8. Le candidat 1.7.10 passe par ViaVersion, ViaBackwards et ViaRewind sur un backend Java 25. Ce n'est pas un serveur nativement 1.7.10. Le profil de règles et de blocs restera à valider séparément.

Aucun modèle ne doit être lancé sans garde BungeeGuard compatible confirmée : backend 127.0.0.1 seulement, proxy authentifié, refus natif des connexions sans jeton, RCON et query désactivés. Le plan ne lit ni ne génère de secret. Vérifier la connexion d'un client réel sur chacune des deux versions et le comportement de la liste d'accès ; ne pas présenter cette vérification statique comme un test de connexion.

Sources : https://github.com/hpfxd/PandaSpigot ; https://github.com/ViaVersion/ViaVersion ; https://docs.papermc.io/velocity/player-information-forwarding/

