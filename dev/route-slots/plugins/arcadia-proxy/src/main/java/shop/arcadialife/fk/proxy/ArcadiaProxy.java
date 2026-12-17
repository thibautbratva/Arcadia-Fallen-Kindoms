package shop.arcadialife.fk.proxy;

import com.google.inject.Inject;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.event.Subscribe;
import com.velocitypowered.api.event.player.ServerPreConnectEvent;
import com.velocitypowered.api.event.proxy.ProxyInitializeEvent;
import com.velocitypowered.api.plugin.Plugin;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import com.velocitypowered.api.proxy.server.ServerInfo;
import java.time.Clock;
import net.kyori.adventure.text.Component;
import shop.arcadialife.fk.common.AccessPolicy;

@Plugin(id="arcadiaproxy", name="ArcadiaProxy", version="0.1.0")
public final class ArcadiaProxy {
    private final ProxyServer proxy;
    private final QaSlots qa;
    private final Clock clock;

    @Inject
    public ArcadiaProxy(ProxyServer proxy) {
        this(proxy,QaSlots.load(System.getProperty("arcadia.qa.slots.file"),Clock.systemUTC().instant()),Clock.systemUTC());
    }

    // Retains the fail-closed entry point for the standalone published-API test.
    public ArcadiaProxy() {this(null,QaSlots.OFF,Clock.systemUTC());}

    ArcadiaProxy(ProxyServer proxy,QaSlots qa,Clock clock){
        this.proxy=proxy;
        this.qa=qa;
        this.clock=clock;
    }

    @Subscribe
    public void onInitialize(ProxyInitializeEvent event){
        if(qa==QaSlots.OFF || !onlineProxy()) return;
        var commands=proxy.getCommandManager();
        SimpleCommand route=this::route;
        commands.register(commands.metaBuilder("fkqa").plugin(this).build(),route);
    }

    private boolean onlineProxy(){return proxy!=null && proxy.getConfiguration().isOnlineMode();}

    // Check the final destination; never replace an earlier plugin denial.
    @Subscribe(priority=Short.MIN_VALUE)
    public void onConnect(ServerPreConnectEvent event) {
        var destination=event.getResult().getServer();
        if (destination.isEmpty()) return;
        var player=event.getPlayer();
        var decision=decide(player,destination.get().getServerInfo());
        if(!decision.allowed) {
            event.setResult(ServerPreConnectEvent.ServerResult.denied());
            player.sendMessage(Component.text(decision.message));
        }
    }

    private AccessPolicy.Decision decide(Player player,ServerInfo info){
        var id=player.getUniqueId();
        String grant=null;
        if(QaSlots.knownSlot(info.getName()) && onlineProxy() && player.isOnlineMode()){
            grant=qa.grant(info.getName(),id,info.getAddress(),clock.instant());
        }
        return AccessPolicy.check(info.getName(),id,player.getProtocolVersion().getProtocol(),grant);
    }

    void route(SimpleCommand.Invocation args){
        if(!(args.source() instanceof Player player) || !onlineProxy() || !player.isOnlineMode()) return;
        String[] parts=args.arguments();
        if(parts.length!=1 || !QaSlots.knownSlot(parts[0])){
            player.sendMessage(Component.text("Utilisation : /fkqa fk-1 ou /fkqa fk-2"));
            return;
        }
        var target=proxy.getServer(parts[0]);
        if(target.isEmpty()){
            player.sendMessage(Component.text("Slot indisponible."));
            return;
        }
        var decision=decide(player,target.get().getServerInfo());
        if(!decision.allowed){
            player.sendMessage(Component.text(decision.message));
            return;
        }
        player.createConnectionRequest(target.get()).fireAndForget();
    }
}
