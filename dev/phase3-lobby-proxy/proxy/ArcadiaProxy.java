package shop.arcadialife.fk.edge;

import com.google.inject.Inject;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.event.*;
import com.velocitypowered.api.event.player.*;
import com.velocitypowered.api.event.proxy.*;
import com.velocitypowered.api.plugin.Plugin;
import com.velocitypowered.api.proxy.*;
import com.velocitypowered.api.proxy.server.RegisteredServer;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;

/** Replacement candidate, NOT a companion to another routing plug-in. No QA or offline-player route. */
@Plugin(id="arcadiaproxy",name="ArcadiaProxy", version="0.3.0-dev")
public final class ArcadiaProxy {
    private final ProxyServer server;
    private LocalWire client;
    private final AtomicBoolean refreshing=new AtomicBoolean();
    private volatile Ping current;
    private record Ping(Directory.Status value,long asOf){}
    @Inject public ArcadiaProxy(ProxyServer server){this.server=server;}
    @Subscribe public void init(ProxyInitializeEvent event){
        if(!server.getConfiguration().isOnlineMode())return;
        client=LocalWire.configured(LocalWire.Scope.PROXY);
        if(client==null)return;
        var cmds=server.getCommandManager();
        cmds.register(cmds.metaBuilder("arcjoin").plugin(this).build(),(SimpleCommand)this::join);
        server.getScheduler().buildTask(this,()->{
            if(refreshing.compareAndSet(false,true))
                client.status().whenComplete((s,e)->{
                    if(e==null)current=new Ping(s,System.nanoTime());
                    refreshing.set(false);
                });
        }).repeat(5,TimeUnit.SECONDS).schedule();
    }
    private static boolean address(RegisteredServer dest){
        var info=dest.getServerInfo();
        var host=info.getAddress();
        return Directory.endpoint(info.getName(),host.getHostString(),host.getPort())
                &&(host.isUnresolved()||"127.0.0.1".equals(host.getAddress().getHostAddress()));
    }
    private boolean trusted(Player p){
        return client!=null&&server.getConfiguration().isOnlineMode()&&p.isOnlineMode()&&p.isActive();
    }
    private void join(SimpleCommand.Invocation args){
        if(!(args.source() instanceof Player p)||!trusted(p))return;
        if(args.arguments().length!=1||!Directory.slot(args.arguments()[0])){
            p.sendMessage(Component.text("Rejoins ta partie depuis le menu du lobby."));return;
        }
        var dest=server.getServer(args.arguments()[0]).filter(ArcadiaProxy::address);
        if(dest.isEmpty()){p.sendMessage(Component.text("Serveur indisponible."));return;}
        // The pre-connect event below is the single authority for every route, including /server.
        p.createConnectionRequest(dest.get()).fireAndForget();
    }
    private static void deny(ServerPreConnectEvent e,String message){
        e.setResult(ServerPreConnectEvent.ServerResult.denied());
        e.getPlayer().sendMessage(Component.text(message,NamedTextColor.RED));
    }
    @Subscribe(priority=Short.MIN_VALUE)
    public EventTask pre(ServerPreConnectEvent event) {
        var next=event.getResult().getServer();
        if(next.isEmpty())return null;
        var dest=next.get();String slot=dest.getServerInfo().getName();
        if(address(dest)&&"lobby".equals(slot))return null;
        Player p=event.getPlayer();
        if(!trusted(p)||!Directory.slot(slot)||!address(dest)){
            deny(event,"Partie indisponible : reste au lobby.");return null;
        }
        // No route until a valid, freshly checked grant. Preserve a denial on timeout or callback failure.
        var prior=event.getResult();
        var pending=ServerPreConnectEvent.ServerResult.denied();
        event.setResult(pending);
        return EventTask.resumeWhenComplete(client.access(slot,p.getUniqueId(),p.getProtocolVersion().getProtocol()).thenAccept(d->{
            if(!d.allowed)deny(event,d.message);
            else if(!trusted(p)||event.getResult()!=pending)
                deny(event,"Destination modifiee. Recommence depuis le lobby.");
            else event.setResult(prior);
        }));
    }
    @Subscribe public void kicked(KickedFromServerEvent e){
        if(!trusted(e.getPlayer())||!Directory.slot(e.getServer().getServerInfo().getName())||!address(e.getServer()))return;
        server.getServer("lobby").filter(ArcadiaProxy::address).ifPresent(lobby->
            e.setResult(KickedFromServerEvent.RedirectPlayer.create(lobby,Component.text("Retour au lobby Arcadia."))));
    }
    @Subscribe public void ping(ProxyPingEvent e){
        var p=current;
        if(p==null||System.nanoTime()-p.asOf()>TimeUnit.SECONDS.toNanos(15)||!e.getResult().isAllowed())return;
        var msg=Component.text("ARCADIA ",NamedTextColor.GOLD).append(Component.text("Fallen Kingdoms\n",NamedTextColor.WHITE))
            .append(Component.text(p.value().free()+" places serveur libres  |  File : "+p.value().waiting(),NamedTextColor.YELLOW));
        e.setPing(e.getPing().asBuilder().description(msg).build());
    }
    @Subscribe public void close(ProxyShutdownEvent e){
        server.getScheduler().tasksByPlugin(this).forEach(t->t.cancel());
        if(client!=null)client.close();
    }
}
