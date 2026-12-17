package shop.arcadialife.fk.guard.legacy;

import com.destroystokyo.paper.event.player.PlayerHandshakeEvent;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.UUID;

public final class GuardChecks {
    private static int checked;
    private static final UUID ID = UUID.fromString("12345678-4321-1234-8012-bbbbccccdddd");
    private static final String KEY = "0123456789abcdef0123456789abcdef";
    private static final String SKIN = "{\"name\":\"textures\",\"value\":\"fixture\",\"signature\":\"sig\"}";
    private static final String PROP = "{\"name\":\"bungeeguard-token\",\"value\":\""+KEY+"\"}";
    private static final String PROPS = "[" + SKIN + "," + PROP + "]";
    private static final String HOST = "localhost";
    private static String wire(String ip,String json) {
        return HOST+"\0"+ip+"\0"+ID.toString().replace("-","")+"\0"+json;
    }
    private static void test(boolean ok,String msg) {
        if (!ok) throw new AssertionError(msg);
        checked++;
    }
    private static PlayerHandshakeEvent check(GuardListener g,String input,String peer,boolean cancelled,boolean failed) {
        PlayerHandshakeEvent evt=new PlayerHandshakeEvent(input,peer,cancelled);
        evt.setFailed(failed);
        g.check(evt);
        test(!evt.isCancelled(),"guard decision must not be bypassed by legacy cancellation fallback");
        return evt;
    }
    public static void main(String[] args) throws Exception {
        GuardListener g = new GuardListener(KEY);
        EventHandler hook=GuardListener.class.getMethod("check",PlayerHandshakeEvent.class).getAnnotation(EventHandler.class);
        test(hook!=null && !hook.ignoreCancelled() && hook.priority()==EventPriority.HIGHEST,"Bukkit dispatch");
        for (boolean cancelled:new boolean[]{false,true}) {
            PlayerHandshakeEvent good=check(g,wire("192.0.2.1",PROPS),"127.0.0.1",cancelled,false);
            test(!good.isFailed(),"forwarded");
            test(good.getUniqueId().equals(ID),"uuid");
            test(good.getSocketAddressHostname().equals("192.0.2.1"),"ip");
            test(good.getServerHostname().equals(HOST),"host");
            test(good.getPropertiesJson().equals("["+SKIN+"]"),"same skin, token removed");
        }
        test(!check(g,wire("2001:db8::1",PROPS),"127.0.0.1",false,false).isFailed(),"IPv6 client");
        test(check(g,wire("192.0.2.1",PROPS),"192.0.2.2",false,false).isFailed(),"not proxy socket");
        test(check(g,wire("192.0.2.1",PROPS),"127.0.0.1",false,true).isFailed(),"does not override other denial");
        test(check(g,HOST,"127.0.0.1",true,false).isFailed(),"no forwarding");
        test(check(g,wire("192.0.2.1","["+SKIN+"]"),"127.0.0.1",false,false).isFailed(),"no token");
        test(check(g,wire("192.0.2.1",PROPS.replace(KEY,KEY+"x")),"127.0.0.1",false,false).isFailed(),"bad token");
        test(check(g,wire("localhost",PROPS),"127.0.0.1",false,false).isFailed(),"must not resolve names");
        test(check(g,wire("192.0.2.1",PROPS.replace("\"sig\"","123")),"127.0.0.1",false,false).isFailed(),"bad signature field");
        test(check(new GuardListener(null),wire("192.0.2.1",PROPS),"127.0.0.1",false,false).isFailed(),"unconfigured");
        test(TokenFile.load("relative.txt")==null,"reject relative path");
        Path sample=Files.createTempFile(Paths.get(args[0]),"test-key-", ".txt");
        try {
            Files.write(sample,(KEY+"\r\n").getBytes(StandardCharsets.US_ASCII));
            test(KEY.equals(TokenFile.load(sample.toAbsolutePath().toString())),"CRLF file");
            Files.write(sample,(KEY+"\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            test(TokenFile.load(sample.toAbsolutePath().toString())==null,"multiple lines");
            Files.write(sample,new byte[1000]);
            test(TokenFile.load(sample.toAbsolutePath().toString())==null,"too large");
        } finally {
            Files.deleteIfExists(sample);
        }
        System.out.println("OK: "+checked+" contrôles sur le vrai PlayerHandshakeEvent PandaSpigot, Java "+System.getProperty("java.version"));
    }
}
