package shop.arcadialife.fk.guard;

import com.destroystokyo.paper.event.player.PlayerHandshakeEvent;
import org.bukkit.event.*;
import java.util.*;
import java.net.InetAddress;
import shop.arcadialife.fk.common.ForwardingGuard;
import shop.arcadialife.fk.common.Json;

public final class GuardListener implements Listener {
    private final String token;
    public GuardListener(String token) {this.token=token;}

    // Paper ignores cancelled events and then falls back to legacy forwarding.
    @EventHandler(priority = EventPriority.HIGHEST, ignoreCancelled = false)
    public void check(PlayerHandshakeEvent event) {
        var priorFailure=event.isFailed();
        event.setCancelled(false);
        event.setFailed(true);
        if(priorFailure || !"127.0.0.1".equals(event.getOriginalSocketAddressHostname())) return;
        String raw=event.getOriginalHandshake();
        if(!ForwardingGuard.verify(raw,token)) return;
        String[] parts=raw.split("\0",5);
        try {
            String address=InetAddress.ofLiteral(parts[1]).getHostAddress();
            String id=parts[2].replace("-","");
            UUID uuid=UUID.fromString(id.substring(0,8)+"-"+id.substring(8,12)+"-"+id.substring(12,16)+"-"+id.substring(16,20)+"-"+id.substring(20));
            List<Object> clean=new ArrayList<>();
            for(Object item:(List<?>)Json.parse(parts[3])) {
                Map<?,?> prop=(Map<?,?>)item;
                if(!"bungeeguard-token".equals(prop.get("name"))) clean.add(prop);
            }
            event.setServerHostname(parts[0]);
            event.setSocketAddressHostname(address);
            event.setUniqueId(uuid);
            event.setPropertiesJson(Json.write(clean));
            event.setFailed(false);
        } catch(IllegalArgumentException ex) {
            // Refuse malformed data; never log a raw handshake or secret.
        }
    }
}
