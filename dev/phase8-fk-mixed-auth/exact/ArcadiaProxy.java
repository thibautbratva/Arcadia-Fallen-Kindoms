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
import java.util.*;
import com.velocitypowered.api.event.connection.PreLoginEvent;
import xyz.kyngs.librelogin.api.LibreLoginApi;
import java.util.concurrent.atomic.AtomicBoolean;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;

/** Loopback-only mixed-access QA candidate. */
@Plugin(id="arcadiaproxy",name="ArcadiaProxy", version="0.3.0-mixed-qa")
public final class ArcadiaProxy {
    private final ProxyServer server;
    private LocalWire client;
    private static final int SERVICE = 36345;
    private record Entry(UUID id, boolean premium){}
    private Map<String,Entry> roster=Map.of();
    private volatile boolean ready;
    private final java.util.concurrent.ConcurrentHashMap<UUID,Player> authenticated = new java.util.concurrent.ConcurrentHashMap<>();
    @Subscribe public void disconnected(com.velocitypowered.api.event.connection.DisconnectEvent e){
        var player=e.getPlayer();
        authenticated.remove(player.getUniqueId(),player);
    }
    @Subscribe public void permissions(com.velocitypowered.api.event.permission.PermissionsSetupEvent e){
        if(!ready||!(e.getSubject() instanceof Player p)||entry(p.getUsername())==null)return;
        var fallback=e.getProvider().createFunction(e.getSubject());
        e.setProvider(subject -> name -> {
            boolean login="librelogin.command.login".equals(name);
            boolean signup=Boolean.getBoolean("arcadia.mixed.qa.signup")&&"librelogin.command.register".equals(name);
            return login||signup?com.velocitypowered.api.permission.Tristate.TRUE:fallback.getPermissionValue(name);
        });
    }
    private static Map<String,Entry> readRoster(java.nio.file.Path path) throws java.io.IOException {
        if(java.nio.file.Files.size(path)>8192)throw new IllegalArgumentException("Invalid roster size");
        var rows=new HashMap<String,Entry>();var ids=new HashSet<UUID>();
        for(String line:java.nio.file.Files.readAllLines(path)){
            String[] fields=line.split(",",-1);
            if(fields.length!=3||!fields[0].matches("[A-Za-z0-9_]{3,16}")
               ||!Set.of("official","guest").contains(fields[1]))throw new IllegalArgumentException("Invalid roster");
            UUID id=UUID.fromString(fields[2]);
            if(!id.toString().equals(fields[2])||!ids.add(id)||rows.putIfAbsent(fields[0].toLowerCase(Locale.ROOT),new Entry(id,fields[1].equals("official")))!=null)
                throw new IllegalArgumentException("Duplicate or invalid roster identity");
        }
        if(rows.size()<3||rows.size()>32||rows.values().stream().noneMatch(Entry::premium))
            throw new IllegalArgumentException("Missing official cohort");
        return Map.copyOf(rows);
    }
    private Entry entry(String name){return roster.get(name.toLowerCase(Locale.ROOT));}
    @Subscribe(priority=Short.MIN_VALUE)
    public void login(PreLoginEvent e){
        if(!e.getResult().isAllowed())return;
        if(!ready||entry(e.getUsername())==null){e.setResult(PreLoginEvent.PreLoginComponentResult.denied(Component.text("Acces FK sur invitation.")));return;}
        if(entry(e.getUsername()).premium())e.setResult(PreLoginEvent.PreLoginComponentResult.forceOnlineMode());
    }
    private final AtomicBoolean refreshing=new AtomicBoolean();
    private volatile Ping current;
    private record Ping(Directory.Status value,long asOf){}
    @Inject public ArcadiaProxy(ProxyServer server){this.server=server;}
    @Subscribe public void init(ProxyInitializeEvent event){
        if(server.getConfiguration().isOnlineMode()||!Boolean.getBoolean("arcadia.mixed.qa")
           ||server.getBoundAddress().getAddress()==null||!"127.0.0.1".equals(server.getBoundAddress().getAddress().getHostAddress())
           ||server.getBoundAddress().getPort()!=36340)return;
        try {roster=readRoster(java.nio.file.Path.of("mixed-roster.csv"));}
        catch(java.io.IOException|RuntimeException ex){return;}
        if(LibreLoginApi.find().isEmpty())return;
        client=LocalWire.configured(LocalWire.Scope.PROXY);
        if(client==null)return;
        @SuppressWarnings("unchecked") var events=(xyz.kyngs.librelogin.api.event.EventProvider<Object,Object>) LibreLoginApi.get().getEventProvider();
        events.subscribe(events.getTypes().authenticated,authEvent->{
            if(authEvent.getPlayer() instanceof Player player&&player.isActive()&&player.getUniqueId().equals(authEvent.getUUID()))
                authenticated.put(player.getUniqueId(),player);
        });
        ready=true;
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
        int port=switch(info.getName()){case "lobby" -> 36342; case "fk-1" -> 30001;case "fk-2" -> 30002;default -> -1;};
        return "127.0.0.1".equals(host.getHostString())&&port==host.getPort()
                &&(host.isUnresolved()||"127.0.0.1".equals(host.getAddress().getHostAddress()));
    }
    private boolean trusted(Player p){
        var row=entry(p.getUsername());
        if(!ready||row==null||!p.isActive()||authenticated.get(p.getUniqueId())!=p)return false;
        try {
            var raw=LibreLoginApi.find().orElseThrow().getAuthorizationProvider();
            @SuppressWarnings("unchecked") var provider=(xyz.kyngs.librelogin.api.authorization.AuthorizationProvider<Player>) raw;
            return MixedAccess.match(new MixedAccess.Evidence(true,p.isOnlineMode(),provider.isAuthorized(p),p.getUniqueId(),
                row.premium()?row.id():null,row.premium()?null:row.id()));
        }catch(RuntimeException|LinkageError e){return false;}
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
        Player p=event.getPlayer();
        var info=dest.getServerInfo(); var endpoint=info.getAddress();
        if(ready&&entry(p.getUsername())!=null&&"auth".equals(slot)&&"127.0.0.1".equals(endpoint.getHostString())&&endpoint.getPort()==36341)return null;
        if(address(dest)&&"lobby".equals(slot)){
            if(!trusted(p))deny(event,"Authentification obligatoire.");
            return null;
        }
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




