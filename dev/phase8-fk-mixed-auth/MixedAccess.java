package shop.arcadialife.fk.edge;

import java.util.UUID;

/** Domain policy: snapshots are supplied by the proxy and its trusted authenticator, never by a packet. */
final class MixedAccess {
    record Evidence(boolean active, boolean online, boolean authorized, UUID actual, UUID official, UUID invited) {}
    static boolean match(Evidence e) {
        if (!e.active() || !e.authorized() || e.actual() == null) return false;
        if (e.online()) return e.official() != null && e.actual().equals(e.official()) && e.invited() == null;
        return e.official() == null && e.invited() != null && e.actual().equals(e.invited());
    }
    static boolean staff(Evidence e) { return e.online() && match(e); }
}
