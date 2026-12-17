# Recette des clients Java 1.8.9 et 1.7.10 — 141

**Pas de service lancé par la préparation.** Exécuter séquentiellement, avec le même compte Minecraft Java officiel validé par Kilyan. La recette ne lit aucun identifiant de connexion ni jeton de compte et n’installe pas le launcher. Elle ne modifie ni ports autorisés au pare-feu, ni services, ni production ni `C:\MinecraftFK\phase1`.

## Déroulé court

1. **Kilyan**, sur son PC : dans le Minecraft Launcher officiel, authentifie lui-même son compte, puis crée une installation Java **release 1.8.9** et lance-la jusqu’au menu. Pas de client modé, spoof de protocole ou mode cracké. Après le premier test, ferme le client et recommence avec **release 1.7.10**.
2. **Père hibou** : laisse se terminer et contrôle les PID/ports de la recette 26.3 actuelle avant tout nouvel essai. Depuis `C:\MinecraftFK\dev\recette-versions`, le prévol est uniquement en lecture : `node legacy-receipt.cjs --check 1.8.9 lobby` puis éventuellement `--check 1.8.9 slot` une fois le JAR route-slots présent. `--self-test` exécute des fixtures, `Build.ps1` recompile le petit garde de recette et ses tests hors ligne.
3. **Père hibou**, uniquement au signal de Kilyan : `node legacy-receipt.cjs --run-public-login --isolated-eula-reviewed 1.8.9 lobby PSEUDO_JAVA_CONFIRME`. Préférer `slot` à `lobby` si le routage QA local et les ressources sont disponibles ; cela teste lobby puis fk-1 pendant la même fenêtre. Ne jamais mettre ce JAR QA en prod. Le flag utilise l’EULA déjà validée pour ce profil jetable, ne l’emploie pas sans accord.
4. **Kilyan**, après ligne READY : Multijoueur → Connexion directe → `141.94.98.217:25565`. Confirme que le terrain et l’interface s’affichent, puis que tu peux marcher. En mode `slot`, tape `/fkqa fk-1` seulement après confirmation du lobby ; vérifie le changement de serveur et que tu peux marcher. Si refus/décrochage, rapporte le message exact, pas d’identifiants. Le port backend n’est jamais destiné au client.
5. **Père hibou** : confirme les preuves correspondant au profil exact : marqueur de protocole Velocity (**47** pour 1.8.9, **5** pour 1.7.10), authentification et jointure Paper, puis en mode `slot` connexion vers fk-1 et jointure Panda. Ne pas déduire « le client joue » d’une réponse de statut ou d’un `Done`. Attendre aussi la confirmation visuelle. Mets fin à l’essai par fichier vide `stop.request` dans le **profil affiché** ou attends le délai de 10 min. Le runner arrête uniquement ses JVM. Pour le second essai, mêmes étapes avec `1.7.10`. Ne pas partager les logs bruts.

## Contrat des ports et configurations

| Composant | Port | Configuration |
| --- | --- | --- |
| Velocity public | 141.94.98.217:25565 | online-mode=true ; BungeeGuard ; un profil officiel et le protocole attendu seulement |
| Lobby Paper 26.3 | 127.0.0.1:35842 | mode Survie paisible + terrain naturel neuf ; ViaVersion 5.13.0, ViaBackwards 5.13.0, ViaRewind 4.2.1 ; whitelist et ArcadiaGuard |
| fk-1, option `slot` | 127.0.0.1:35843 | PandaSpigot 1.8.8 b227 ; ArcadiaGuard, whitelist, RCON et query désactivés ; un slot seulement |

- Le slot `1.8.9` utilise Java 8 et aucun Via backend ; le slot `1.7.10` utilise Java 25 + les trois Via. Les deux tournent sur un serveur **1.8.8**, pas sur un serveur natif 1.7.10. Ne pas conclure compatibilité de blocs, recettes et mécanique tant que pas testées.
- Le lobby installé pendant la recette 26.3 chargeait les trois versions de Via; les listes Via `block-versions` et `block-protocols` étaient vides. Les notes officielles [ViaRewind](https://github.com/ViaVersion/ViaRewind), [ViaBackwards](https://github.com/ViaVersion/ViaBackwards), [Velocity forwarding](https://docs.papermc.io/velocity/player-information-forwarding/) décrivent la traduction et le transfert. L’inspection locale de Velocity 4.4.1 confirme que force-key-authentication n’impose pas de clé 1.19 aux deux versions legacy. Cela ne remplace pas l’essai avec de vrais clients.
- Mode `slot` : dépend de `C:\MinecraftFK\dev\route-slots\build\ArcadiaProxy-0.1.0.jar` comme remplacement séparé d’ArcadiaProxy uniquement dans cette copie. Son grant de test local, mono-joueur/slot, a une échéance UTC ≤13 min ; la session interactive s’arrête après 10 min. Pas de bypass et pas de grant permanent.
- Limites Java : Velocity 512 Mio, Paper 1 Gio, Panda optionnel 768 Mio, 2 CPU visibles par JVM de test. Le prévol refuse de démarrer sous 5 Gio de RAM libre (7 Gio avec Panda), ou 4 Gio de disque. Le repo et la production sont simplement lus. Le téléchargement de dépendances Mojang par les lanceurs serveur peut survenir **uniquement pendant un essai demandé**. Les clés BungeeGuard maison ne sont pas réutilisées.
