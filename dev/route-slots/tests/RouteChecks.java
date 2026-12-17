package shop.arcadialife.fk.proxy;

import com.velocitypowered.api.command.*;
import com.velocitypowered.api.event.connection.*;
import com.velocitypowered.api.event.player.ServerPreConnectEvent;
import com.velocitypowered.api.event.proxy.ProxyInitializeEvent;
import com.velocitypowered.api.network.ProtocolVersion;
import com.velocitypowered.api.proxy.*;
import com.velocitypowered.api.proxy.config.ProxyConfig;
import com.velocitypowered.api.proxy.server.*;
import java.net.*;
import java.lang.reflect.Proxy;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.*;
import java.util.function.BiFunction;

public final class RouteChecks {
    private static final UUID TESTER=UUID.fromString("12345678-4321-1234-8012-bbbbccccdddd");
    private static final UUID OTHER=UUID.fromString("33345678-4321-1234-8012-bbbbccccdddd");
    private static final Instant START=Instant.parse("2026-12-16T04:30:00Z");
    private static final String CONFIG="{\"expiresAt\":\"2026-12-16T04:40:00Z\",\"players\":[\""+TESTER+
          "\"],\"slots\":{\"fk-1\":\"1.8.9\",\"fk-2\":\"26.3\"}}";
    private static final AtomicInteger routes=new AtomicInteger();
    private static int checked;
    private static <T> T mock(Class<T> type,BiFunction<String,Object[],Object> f) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},(o,m,args)->f.apply(m.getName(),args)));
    }
    private static RegisteredServer server(String name, String host) {
        return mock(RegisteredServer.class,(n,a)->n.equals("getServerInfo")?
                    new ServerInfo(name,InetSocketAddress.createUnresolved(host,35843)):null);
    }
    private static Player player(UUID id,ProtocolVersion proto,boolean online) {
        return mock(Player.class,(n,a)->switch(n) {
            case "getUniqueId" -> id;
            case "getProtocolVersion" -> proto;
            case "getCurrentServer" -> Optional.empty();
            case "isOnlineMode" -> online;
            case "createConnectionRequest" -> mock(ConnectionRequestBuilder.class,(method,args)->{
                if(method.equals("fireAndForget")) routes.incrementAndGet();
                return null;
            });
            default -> null;
        });
    }
    private static ProxyServer proxy(boolean online) {
        return mock(ProxyServer.class,(n,a)->switch(n) {
            case "getConfiguration" -> mock(ProxyConfig.class,(m,args)->m.equals("isOnlineMode")?online:null);
            case "getServer" -> "fk-1".equals(a[0])?Optional.of(server("fk-1","127.0.0.1")):Optional.empty();
            default -> null;
        });
    }
    private static void test(boolean ok,String label) {
        if (!ok) throw new AssertionError(label);
        checked++;
    }
    private static boolean allowed(ArcadiaProxy p,Player p1,String slot,String host) {
        var e=new ServerPreConnectEvent(p1,server(slot,host),null);
        p.onConnect(e);
        return e.getResult().isAllowed();
    }
    private static void runCommand(ArcadiaProxy p,CommandSource caller,String...args) {
        p.route(mock(SimpleCommand.Invocation.class,(n,a)->switch(n){
            case "source" -> caller; case "arguments" -> args; default -> null;
        }));
    }
    public static void main(String[] args) throws Exception {
        ProtocolVersion[] versions={ProtocolVersion.MINECRAFT_1_7_6,ProtocolVersion.MINECRAFT_1_8,ProtocolVersion.MINECRAFT_26_3};
        String[] names={"1.7.10","1.8.9","26.3"};
        test(versions[0].getProtocol()==5 && versions[1].getProtocol()==47 && versions[2].getProtocol()==777,"Velocity protocol mapping");
        Player normal=player(TESTER,versions[1],true);
        test(allowed(new ArcadiaProxy(),normal,"lobby","127.0.0.1"),"lobby preserved");
        test(!allowed(new ArcadiaProxy(),normal,"fk-1","127.0.0.1"),"off by default");
        for (int i=0;i<3;i++) {
            QaSlots q=QaSlots.parse(CONFIG.replace("\"fk-1\":\"1.8.9\"","\"fk-1\":\""+names[i]+"\""),START);
            ArcadiaProxy p=new ArcadiaProxy(proxy(true),q,Clock.fixed(START,ZoneOffset.UTC));
            for (int j=0;j<3;j++)
                test(allowed(p,player(TESTER,versions[j],true),"fk-1","127.0.0.1")== (i==j),"three-way "+i+"/"+j);
        }
        QaSlots q=QaSlots.parse(CONFIG,START);
        ArcadiaProxy p=new ArcadiaProxy(proxy(true),q,Clock.fixed(START,ZoneOffset.UTC));
        test(!allowed(p,player(OTHER,versions[1],true),"fk-1","127.0.0.1"),"different UUID");
        test(!allowed(p,player(TESTER,versions[1],false),"fk-1","127.0.0.1"),"offline player");
        test(!allowed(new ArcadiaProxy(proxy(false),q,Clock.fixed(START,ZoneOffset.UTC)),normal,"fk-1","127.0.0.1"),"offline proxy");
        test(!allowed(p,normal,"fk-1","192.0.2.3"),"public backend");
        test(!allowed(p,normal,"fk-1","localhost"),"DNS aliases disallowed");
        test(!allowed(p,normal,"unlisted","127.0.0.1"),"unknown slot");
        test(allowed(p,player(TESTER,versions[2],true),"fk-2","127.0.0.1"),"second slot");
        test(!allowed(p,normal,"fk-2","127.0.0.1"),"slot version differs");
        test(!allowed(new ArcadiaProxy(proxy(true),q,Clock.fixed(START.plusSeconds(600),ZoneOffset.UTC)),normal,"fk-1","127.0.0.1"),"expiry");
        for(String invalid:new String[]{null,"{}","broken",
                CONFIG.replace("04:40:00","04:20:00"),CONFIG.replace("04:40:00","04:46:00"),
                CONFIG.replace("fps","invalid").replace("\"players\"","\"parole\""),
                CONFIG.replace(TESTER.toString(),"not UUID"),CONFIG.replace(TESTER.toString(),TESTER+"\",\""+TESTER),
                CONFIG.replace("1.8.9","latest"),CONFIG.replace("fk-2","lobby"),CONFIG.replace("fk-2","fk-1"),
                CONFIG.replace("04:40:00Z","05:40:00+01:00")}) {
            var bad=new ArcadiaProxy(proxy(true),QaSlots.parse(invalid,START),Clock.fixed(START,ZoneOffset.UTC));
            test(!allowed(bad,normal,"fk-1","127.0.0.1"),"invalid fail-closed");
        }
        var prior=new ServerPreConnectEvent(normal,server("fk-1","127.0.0.1"),null);
        prior.setResult(ServerPreConnectEvent.ServerResult.denied());
        p.onConnect(prior);
        test(!prior.getResult().isAllowed(),"earlier denial preserved");
        var redirected=new ServerPreConnectEvent(normal,server("lobby","127.0.0.1"),null);
        redirected.setResult(ServerPreConnectEvent.ServerResult.allowed(server("fk-2","127.0.0.1")));
        p.onConnect(redirected);
        test(!redirected.getResult().isAllowed(),"real destination rechecked");
        runCommand(p,player(OTHER,versions[1],true),"fk-1");
        runCommand(p,player(TESTER,versions[0],true),"fk-1");
        runCommand(p,mock(CommandSource.class,(n,a)->null),"fk-1");
        runCommand(p,normal,"fk-2");
        runCommand(p,normal);
        test(routes.get()==0,"no rejected command transfer");
        runCommand(p,normal,"fk-1");
        test(routes.get()==1,"only the allowed command requests transfer");
        Path input=Files.createTempFile(Path.of(args[0]),"acl-fixture-",".json");
        try {
            Files.writeString(input, CONFIG);
            test(allowed(new ArcadiaProxy(proxy(true),QaSlots.load(input.toString(),START),Clock.fixed(START,ZoneOffset.UTC)),normal,"fk-1","127.0.0.1"),"real local config file");
            test(!allowed(new ArcadiaProxy(proxy(true),QaSlots.load(input.getFileName().toString(),START),Clock.fixed(START,ZoneOffset.UTC)),normal,"fk-1","127.0.0.1"),"relative filename rejected");
        } finally {Files.deleteIfExists(input);}
        System.out.println("OK: "+checked+" contrôles ACL et événements de Velocity.");
    }
}
