import com.destroystokyo.paper.event.player.PlayerHandshakeEvent;
import shop.arcadialife.fk.guard.GuardListener;
import java.util.UUID;
public class GuardTest {
    static int checks;
    static final String key=UUID.randomUUID().toString();
    static final String uuid="bc7f38c6-d142-4fb9-93bf-ef098b421f74";
    static final String normal="play.arcadialife.shop\0"+"192.0.2.3\0"+uuid.replace("-","")+"\0"+
        "[{\"name\":\"textures\",\"value\":\"test\"},{\"name\":\"bungeeguard-token\",\"value\":\""+key+"\"}]";
    static void run(String message,String ip,String token,boolean pass) {
        var e=new PlayerHandshakeEvent(message,ip,true);
        new GuardListener(token).check(e);
        if(e.isCancelled() || e.isFailed()==pass)throw new AssertionError("reject/accept "+checks);
        if(pass&&(!e.getUniqueId().equals(UUID.fromString(uuid)) || !e.getPropertiesJson().equals("[{\"name\":\"textures\",\"value\":\"test\"}]")
          || !e.getSocketAddressHostname().equals("192.0.2.3")|| !e.getServerHostname().equals("play.arcadialife.shop")))
           throw new AssertionError("forwarding");
        checks++;
    }
    public static void main(String[] args) {
        run(normal,"127.0.0.1",key,true);
        run(normal,"127.0.0.1",null,false);
        run(normal,"127.0.0.1","F".repeat(36),false);
        run(normal,"192.0.2.6",key,false);
        run("play.arcadialife.shop","127.0.0.1",key,false);
        run(normal.replace("192.0.2.3","not-an-ip"),"127.0.0.1",key,false);
        run(normal.replace("textures","bungeeguard-token"),"127.0.0.1",key,false);
        run(normal.replace("bungeeguard-token","foo"),"127.0.0.1",key,false);
        System.out.println("PASS "+checks+" Paper PlayerHandshakeEvent cases");
    }
}