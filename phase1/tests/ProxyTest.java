import java.net.*;
import java.util.UUID;
import java.lang.reflect.Proxy;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.server.*;
import com.velocitypowered.api.network.ProtocolVersion;
import com.velocitypowered.api.event.player.ServerPreConnectEvent;
import shop.arcadialife.fk.proxy.ArcadiaProxy;

public class ProxyTest {
    static final UUID uid=UUID.randomUUID();
    static final Player player=(Player)Proxy.newProxyInstance(Player.class.getClassLoader(), new Class[]{Player.class},
        (o,m,a)->switch(m.getName()){
            case "getUniqueId" -> uid;
            case "getProtocolVersion" -> ProtocolVersion.getProtocolVersion(47);
            case "getCurrentServer" -> java.util.Optional.empty();
            default -> null;
        });
    public static void main(String[] args) {
        for(String target:new String[]{"lobby","fk-1","fk-2","unlisted"}){
            var info=new ServerInfo(target,new InetSocketAddress("127.0.0.1",30000));
            var server=(RegisteredServer)Proxy.newProxyInstance(RegisteredServer.class.getClassLoader(),new Class[]{RegisteredServer.class},
                 (o,m,a)->m.getName().equals("getServerInfo")?info:null);
            var evt=new ServerPreConnectEvent(player,server,null);
            new ArcadiaProxy().onConnect(evt);
            if(evt.getResult().isAllowed()!=target.equals("lobby"))throw new AssertionError(target);
        }
        System.out.println("PASS 4 ServerPreConnectEvent cases (no orchestrator grant)");
    }
}