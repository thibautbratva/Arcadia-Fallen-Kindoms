package shop.arcadialife.fk.common;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** Admission BungeeGuard. L'adresse du pair doit aussi etre locale au niveau du serveur. */
public final class ForwardingGuard {
    private static final String PROPERTY = "bungeeguard-token";
    private static final Pattern ID = Pattern.compile("[0-9a-fA-F]{32}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");
    private static final Pattern TOKEN = Pattern.compile("[!-~]{32,256}");
    private ForwardingGuard() {}

    /** Format Velocity : hote NUL adresse NUL UUID NUL tableau des proprietes. */
    public static boolean verify(String handshake, String expectedToken) {
        if (handshake == null || handshake.length() > 32767) return false;
        String[] parts = handshake.split("\0", 5);
        return parts.length == 4 && !parts[0].isEmpty() && !parts[1].isEmpty()
            && ID.matcher(parts[2]).matches() && verifyProperties(parts[3], expectedToken);
    }

    /** Verification sans journalisation des donnees privees ni du jeton. */
    public static boolean verifyProperties(String propertiesJson, String expectedToken) {
        if (propertiesJson == null || propertiesJson.length() > 32767
                || expectedToken == null || !TOKEN.matcher(expectedToken).matches()) return false;
        Object parsed;
        try {
            parsed = Json.parse(propertiesJson);
        } catch (IllegalArgumentException ex) {
            return false;
        }
        if (!(parsed instanceof List<?>)) return false;
        String candidate = null;
        for (Object element : (List<?>) parsed) {
            if (!(element instanceof Map<?, ?>)) return false;
            Map<?, ?> p = (Map<?, ?>) element;
            Object name = p.get("name");
            Object value = p.get("value");
            if (!(name instanceof String) || !(value instanceof String)) return false;
            if (PROPERTY.equals(name)) {
                if (candidate != null) return false;
                candidate = (String) value;
            }
        }
        return candidate != null && TOKEN.matcher(candidate).matches()
            && MessageDigest.isEqual(expectedToken.getBytes(StandardCharsets.US_ASCII),
                    candidate.getBytes(StandardCharsets.US_ASCII));
    }
}
