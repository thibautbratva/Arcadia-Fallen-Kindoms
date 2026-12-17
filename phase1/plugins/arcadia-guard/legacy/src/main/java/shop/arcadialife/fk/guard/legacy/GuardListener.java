package shop.arcadialife.fk.guard.legacy;

import com.destroystokyo.paper.event.player.PlayerHandshakeEvent;
import com.google.common.net.InetAddresses;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import shop.arcadialife.fk.common.ForwardingGuard;
import shop.arcadialife.fk.common.Json;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class GuardListener implements Listener {
    private final String token;
    public GuardListener(String token) {
        this.token=token;
    }

    @EventHandler(priority=EventPriority.HIGHEST, ignoreCancelled=false)
    public void check(PlayerHandshakeEvent event) {
        // Panda evaluates failed only if the event wasn't cancelled. Do not select its unsigned legacy fallback.
        boolean priorFailure=event.isFailed();
        event.setCancelled(false);
        event.setFailed(true);
        if (priorFailure) return;
        event.setFailMessage("Connecte-toi via le proxy Arcadia.");
        if (!"127.0.0.1".equals(event.getOriginalSocketAddressHostname())) return;
        String raw=event.getOriginalHandshake();
        if (!ForwardingGuard.verify(raw,token)) return;
        String[] parts=raw.split("\0",5);
        try {
            // InetAddresses parses numeric literals without DNS lookup.
            String address=InetAddresses.forString(parts[1]).getHostAddress();
            String id=parts[2].replace("-","");
            UUID uuid=UUID.fromString(id.substring(0,8)+"-"+id.substring(8,12)+"-"
                    +id.substring(12,16)+"-"+id.substring(16,20)+"-"+id.substring(20));
            List<Object> clean=new ArrayList<Object>();
            for (Object item : (List<?>) Json.parse(parts[3])) {
                Map<?,?> property=(Map<?,?>) item;
                Object signature=property.get("signature");
                if (signature!=null && !(signature instanceof String)) return;
                if (!"bungeeguard-token".equals(property.get("name"))) clean.add(property);
            }
            event.setServerHostname(parts[0]);
            event.setSocketAddressHostname(address);
            event.setUniqueId(uuid);
            event.setPropertiesJson(Json.write(clean));
            event.setFailed(false);
        } catch (IllegalArgumentException ex) {
            // Malformed data remains denied; never log the raw handshake or token.
        }
    }
}
