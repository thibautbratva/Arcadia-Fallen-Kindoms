# ArcadiaProxy : accès temporaire aux slots de recette

Remplacement du JAR ArcadiaProxy, même identifiant arcadiaproxy. Ne pas installer les deux exemplaires. Module spécifique aux essais, sans orchestrateur ni publication. Aucun port modifié ; le proxy doit rester en mode en ligne et chaque slot inscrit doit rester sur 127.0.0.1 avec sa garde déjà configurée.

Le comportement par défaut reste celui de Phase 1 : lobby autorisé, tous les slots fermés. Aucun accès de jeu n'est accordé si l'option JVM -Darcadia.qa.slots.file n'est pas renseignée. À la préparation d'une recette, créer un fichier JSON local à chemin absolu, limité à 4 Kio et sans clé inconnue. Le fichier est chargé une fois au démarrage. Exemple de forme uniquement (les valeurs ne fonctionneront pas telles quelles) :

    {
      "expiresAt": "AAAA-MM-JJTHH:MM:SSZ",
      "players": ["12345678-4321-1234-8012-bbbbccccdddd"],
      "slots": {"fk-1": "1.8.9"}
    }

Choisir l'UUID réel du compte Java autorisé, en minuscules, et une échéance UTC future de 15 minutes au plus depuis le démarrage du proxy. Le contrôle réévalue l'échéance à chaque tentative. Éditer ou effacer le fichier pendant l'essai ne prend pas effet avant un redémarrage ; arrêter le proxy pour révoquer avant l'échéance. Le test doit rester borné par le minuteur de son runner.

Le joueur rejoint le lobby authentifié puis utilise /fkqa fk-1 (ou fk-2 si configuré). L'autorisation est vérifiée à la commande et à chaque ServerPreConnectEvent, y compris si un autre plugin redirige l'accès. Refus si le proxy ou le joueur n'est pas authentifié, l'UUID non inscrit, la version différente ou l'adresse du backend non locale. Ne jamais donner accès à un slot de test sans sa garde serveur.

Versions : 1.7.10 → protocole 5 ; 1.8.9 → protocole 47 ; 26.3 → protocole 777. On contrôle les identifiants de protocole publiés par Velocity, pas les microversions d'un client qui partagent le même protocole. Ceci n'établit pas le fonctionnement de ViaRewind ou d'un vrai client 1.7.10.

Vérification hors serveur : .\build-offline.ps1. Produit build\ArcadiaProxy-0.1.0.jar, avec 39 tests ACL/commande/événements et 4 vérifications bootstrap du snapshot. L'intégration utilise uniquement des fixtures et l'API du JAR Velocity 4.4.1-1 déjà présent. Aucun serveur lancé dans cette étape.
