# Arcadia FK — accès mixte : candidat de recette locale uniquement

Le proxy QA est compilé avec le JDK 25 de MinecraftFK. Il vérifie l'authentification active via l'API LibreLogin Next puis compare l'identité de la session au rôle et à l'UUID du registre. Il garde des transferts privés (auth 36341, lobby 36342, FK 36343/36344, décisions HTTP 36345) et demande une autorisation de match au service dédié. Les comptes officiels inscrits passent par un challenge Mojang même en configuration mixte ; un compte invité ne peut franchir le contrôle en se présentant comme compte officiel.

## Provenance
- LibreLogin Next : tag 0.26.6 du dépôt public samupro-dev/LibreLoginNext, commit 3f5846df36f29eb34283d9692ec524087bb31597 ; SHA-256 du JAR 22ebfca115a4f928b4761b2551c1601d59b5d886d8db20583d85b1d535a2694f, vérifié contre le digest de l'actif officiel GitHub.
- Proxy QA : SHA-256 7007ed093bbb319de03cb6a1492d79667f9b95cfa9d06bfb46d60859b376abf5.
- Ne pas remplacer le proxy produit par ce JAR. Ne pas exposer les backends ; le smoke n'a utilisé aucun forwarding ni backend.

## Vérifié le 17/12
- 21 vérifications du modèle d'identité + 7 du registre ont passé.
- Velocity 4.4.1 + les deux JARs ont chargé, SQLite a validé son schéma ; socket 127.0.0.1:36340 et arrêt normal.
- Client de test protocole 47 : nom fictif non inscrit refusé avant lobby ; nom faux réservé comme officiel déclenche le challenge chiffré attendu. Aucune session réelle ni mot de passe transmis. Laisser le délai anti-reconnexion entre les deux tests.
- Réexécution : smoke-c8944c1f9a284f82a5a4f1a0895077d0/verify-proxy.cjs avec node dans le dossier du script. Son registre est synthétique. Il démarre puis arrête uniquement le proxy de recette.

## Non vérifié
- Enregistrement et reconnexion d'un vrai invité ; transfert réussi des deux types vers le même match ; vrais UUID Mojang et droits du staff. Le rôle hôte/admin devra être conditionné à un UUID officiel dans le roster partagé et les permissions du serveur de match, pas seulement vérifié par le proxy. Permissions interdites à tout invité. Le test d'identité en mémoire n'établit pas cette propriété du backend.
- Vérifier le routage via service HTTP de recette, le forwarding BungeeGuard compatible 1.8 et la prise en charge du lobby d'authentification. Préparer des comptes invités réservés avant test, sans ouverture des inscriptions publiques. Faire la recette négative (pas d'authentification, mauvais roster, contournement du lobby, accès direct au backend et droits hôte/admin invitée), puis seulement la recette humaine.
- Ne pas donner de mots de passe dans le chat assistant. Aucun service en production modifié.
## Recette R2 et R3, résultats supplémentaires
- R2 SHA-256 3DBD4763E2D1A1D98FB173215CB314A91AEA005EB0BB76E67A6E64CB78E57427. Le proxy exige l’événement LibreLogin relié à l’objet Player exact, en plus de la vérification active du fournisseur. R2: guest-e2e-uvDJuN, quatre arrêts propres, invite 1.8.9 enregistré, reconnecté en repassant par login, mêmes UUID et transfert conditionné à une décision fraîche. Les trois backends Panda sont réels ; seul le service de place de cette recette est une doublure.
- R3 SHA-256 70FCE492338112CF1A610FF0F06465B3F4E15627C76E6DC51C09AF57146C24EC. Dans lisiere-e2e-qAUQB7, mêmes vrais auth/lobby, vrai APIGateway + repository SQLite + Orchestrator et JAR FK Legacy exact 0BE60CA3991CBE24E61DC92FD8BA1D5ABDB4D522EB3DC781D88920FA73BBDA44. Pas de grant avant READY. READY publié par le runner après lecture indépendante de FK_BINDING_READY et WAITING ; le JAR propre n’envoie pas l’ACK HTTP de l’ancienne fixture. Une vraie décision autorisée a transféré le profil invité, même UUID, dans Lisière sur 0.5, 70, 0.5. Le terrain et le spawn sont réels.
- Le run qAUQB7 n’a pas validé la commande non-hôte parce qu’elle est partie pendant la transition ; un retest attend la fin de la transition.
- Aucun accès distant approuvé identifié : ni service OpenSSH Server, ni service/adaptateur VPN compatible visible sur 141. Pour un futur essai distant, ne transférer que le flux vers 127.0.0.1:36340 via un tunnel TCP privé filtré et approuvé, pas les backends 30001/30002 ni le service 30100. L’adresse de boucle locale n’est pas une adresse publique de test.

## Résultat terminal R3 : lisiere-e2e-sffKrP
Runner lisiere-e2e.cjs EXIT 0. Le refus authentique /fk start du non-hôte est lu sur le candidat réel après l'arrivée en jeu. La reconnexion doit repasser par la zone d'authentification ; sans login, aucun nouvel appel de place. Après login, UUID identique et nouvel accès réel à Lisière. Les quatre JVM sortent avec code 0 ; netstat confirme 30001, 30100 et 36340-36342 libérés.

Le profil exécuté contient des joueurs fictifs, la possibilité de première inscription réservée à cette QA, et ne doit pas servir de profil humain. Pour une séance distante, créer un profil isolé distinct selon RECETTE_HUMAINE.md ; pas d'IP/port de connexion joueur vérifié aujourd'hui.
