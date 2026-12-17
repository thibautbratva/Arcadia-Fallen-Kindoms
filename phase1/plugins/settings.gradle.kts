rootProject.name = "arcadia-plugins"

// Bibliothèque commune (Java 8 pur) : JSON, contrôle du jeton de poignée de main.
include("common")
// ArcadiaGuard : refuse toute connexion qui ne vient pas de notre proxy Velocity.
include("arcadia-guard:legacy", "arcadia-guard:modern")
// ArcadiaProxy : plugin Velocity (accès aux slots, contrôle de version, MOTD).
include("arcadia-proxy")
