package shop.arcadialife.fk.common;

import java.util.Map;
import java.util.UUID;

/**
 * Politique de passage du lobby vers un slot. La reponse doit venir de
 * l'orchestrateur local authentifie, a chaque tentative, jamais du client.
 */
public final class AccessPolicy {
    private AccessPolicy() {}

    public static final class Decision {
        public final boolean allowed;
        public final String message;
        private Decision(boolean allowed, String message) {
            this.allowed = allowed;
            this.message = message;
        }
    }

    private static final Decision OK = new Decision(true, "");
    private static final Decision REFUSED = new Decision(false, "Aucune place ne t'est attribuée dans cette partie.");
    private static final Decision UNAVAILABLE = new Decision(false, "Vérification indisponible. Réessaie depuis le lobby.");

    public static Decision check(String slot, UUID player, int clientProtocol, String authorizationJson) {
        if (player == null) return REFUSED;
        if ("lobby".equals(slot)) return OK;
        if (!"fk-1".equals(slot) && !"fk-2".equals(slot)) return REFUSED;
        if (authorizationJson == null || authorizationJson.length() > 4096) return UNAVAILABLE;
        Map<String, Object> response;
        try {
            response = Json.parseObject(authorizationJson);
        } catch (IllegalArgumentException ex) {
            return UNAVAILABLE;
        }
        if (!Boolean.TRUE.equals(response.get("allowed"))
                || !slot.equals(response.get("slot"))
                || !player.toString().equals(response.get("uuid"))) return REFUSED;

        Object version = response.get("version");
        int required;
        String label;
        if ("1.7.10".equals(version)) {
            required = 5;
            label = "1.7.10";
        } else if ("1.8.9".equals(version)) {
            required = 47;
            label = "1.8.9";
        } else if ("26.3".equals(version) || "latest".equals(version)) {
            required = 777;
            label = "26.3";
        } else {
            return UNAVAILABLE;
        }
        if (!Long.valueOf(required).equals(response.get("protocol"))) return UNAVAILABLE;
        if (required == clientProtocol) return OK;
        return new Decision(false, "Cette partie se joue en " + label + ". Relance Minecraft en " + label + ".");
    }
}
