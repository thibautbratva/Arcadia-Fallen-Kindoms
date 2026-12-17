package shop.arcadialife.fk.edge;

import com.velocitypowered.api.proxy.*;
import com.velocitypowered.api.proxy.config.ProxyConfig;
import com.velocitypowered.api.proxy.server.*;
import com.velocitypowered.api.network.ProtocolVersion;
import com.velocitypowered.api.event.*;
import com.velocitypowered.api.event.player.ServerPreConnectEvent;
import java.net.InetSocketAddress;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import java.util.function.Function;

public class ProxyChecks {
    static int checks;
    static void ok(boolean b){if(!b)throw new AssertionError("case "+(checks+1));checks++;}
    static <T> T stub(Class<T> c,Function<String,Object> fn){
        return c.cast(java.lang.reflect.Proxy.newProxyInstance(c.getClassLoader(),new Class<?>[]{c},(p,m,a)->fn.apply(m.getName())));
    }
    static void await(EventTask t)throws Exception{
        if(t==null)return;
        var future=new CompletableFuture<Boolean>();
        t.execute(new Continuation(){
            public void resume(){future.complete(true);}
            public void resumeWithException(Throwable x){future.completeExceptionally(x);}
        });
        future.get(3,TimeUnit.SECONDS);
    }
    static RegisteredServer dest(String name,int port){
        var info=new ServerInfo(name,new InetSocketAddress("127.0.0.1",port));
        return stub(RegisteredServer.class,n->n.equals("getServerInfo")?info:null);
    }
    public static void main(String[] args)throws Exception{
        var playerId=UUID.fromString("10000000-0000-4000-8000-000000000001");
        var online=new AtomicBoolean(true);
        var protocol=new AtomicInteger(47);
        var config=stub(ProxyConfig.class,m->m.equals("isOnlineMode"));
        var proxy=stub(ProxyServer.class,m->m.equals("getConfiguration")?config:null);
        Player p=stub(Player.class,m->switch(m){
            case "getCurrentServer" -> Optional.empty();
            case "getUniqueId" -> playerId;
            case "isActive" -> true;
            case "isOnlineMode" -> online.get();
            case "getProtocolVersion" -> ProtocolVersion.getProtocolVersion(protocol.get());
            default -> null;
        });
        var plugin=new ArcadiaProxy(proxy);
        var target=dest("fk-1",30001);
        var denied=new ServerPreConnectEvent(p,target,null);await(plugin.pre(denied));ok(!denied.getResult().isAllowed());
        var lobby=new ServerPreConnectEvent(p,dest("lobby",30000),null);await(plugin.pre(lobby));ok(lobby.getResult().isAllowed());
        var queries=new AtomicInteger();
        var gate=new CountDownLatch(1);
        try(var fake=new LocalWire(LocalWire.Scope.PROXY,(path,key)->{
            queries.incrementAndGet();
            try{gate.await(1,TimeUnit.SECONDS);}catch(InterruptedException e){throw new java.io.IOException();}
            return "{\"schema\":1,\"uuid\":\""+playerId+"\",\"allowed\":true,\"version\":\"1.8.9\",\"protocol\":47,\"slot\":\"fk-1\"}";
        })){
            var field=ArcadiaProxy.class.getDeclaredField("client");field.setAccessible(true);field.set(plugin,fake);
            var prior=new ServerPreConnectEvent(p,target,null);prior.setResult(ServerPreConnectEvent.ServerResult.denied());
            await(plugin.pre(prior));ok(!prior.getResult().isAllowed());ok(queries.get()==0);
            var other=new ServerPreConnectEvent(p,dest("fk-1",30002),null);await(plugin.pre(other));ok(!other.getResult().isAllowed());
            online.set(false);
            var insecure=new ServerPreConnectEvent(p,target,null);await(plugin.pre(insecure));ok(!insecure.getResult().isAllowed());ok(queries.get()==0);
            online.set(true);
            var yes=new ServerPreConnectEvent(p,target,null);var t=plugin.pre(yes);
            ok(!yes.getResult().isAllowed());gate.countDown();await(t);
            ok(yes.getResult().isAllowed());ok(queries.get()==1);
            protocol.set(5);
            var no=new ServerPreConnectEvent(p,target,null);await(plugin.pre(no));ok(!no.getResult().isAllowed());ok(queries.get()==2);
            protocol.set(47);
            var wrong=new ServerPreConnectEvent(p,dest("fk-2",30002),null);await(plugin.pre(wrong));ok(!wrong.getResult().isAllowed());
        }
        var offline=new ServerPreConnectEvent(p,target,null);await(plugin.pre(offline));ok(!offline.getResult().isAllowed());
        System.out.println("PASS "+checks+" Velocity event checks (real ServerPreConnectEvent, mock identity and transport)");
    }
}
