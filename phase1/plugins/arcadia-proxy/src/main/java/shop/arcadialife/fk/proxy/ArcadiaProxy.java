package shop.arcadialife.fk.proxy;

import com.velocitypowered.api.event.Subscribe;
import com.velocitypowered.api.event.player.ServerPreConnectEvent;
import com.velocitypowered.api.plugin.Plugin;
import net.kyori.adventure.text.Component;
import shop.arcadialife.fk.common.AccessPolicy;

@Plugin(id="arcadiaproxy", name="ArcadiaProxy", version="0.1.0")
public final class ArcadiaProxy {
    // Bootstrap: no slot access without an orchestrator grant. Never invent one.
    @Subscribe
    public void onConnect(ServerPreConnectEvent event) {
        var destination=event.getResult().getServer();
        if (destination.isEmpty()) return;
        var player=event.getPlayer();
        var decision=AccessPolicy.check(destination.get().getServerInfo().getName(),player.getUniqueId(),
            player.getProtocolVersion().getProtocol(),null);
        if(!decision.allowed) {
            event.setResult(ServerPreConnectEvent.ServerResult.denied());
            player.sendMessage(Component.text(decision.message));
        }
    }
}
