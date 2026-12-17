package shop.arcadialife.fk.common;

import java.util.UUID;

/** Tests sans serveur, sans secrets locaux et sans telechargement. */
public final class CommonChecks {
    private static int count;
    private static final UUID PLAYER = UUID.fromString("12345678-4321-1234-8012-bbbbccccdddd");
    private static final String TOKEN = "0123456789abcdef0123456789abcdef";
    private static final String PROP = "{\"name\":\"bungeeguard-token\",\"value\":\""+TOKEN+"\",\"signature\":\"\"}";
    private static final String JSON = "[{\"name\":\"textures\",\"value\":\"fixture\"}," + PROP + "]";
    private static void test(boolean ok, String label) {
        if (!ok) throw new AssertionError(label);
        count++;
    }
    private static String grant(String version, int protocol) {
        return "{\"uuid\":\""+PLAYER+"\",\"slot\":\"fk-1\",\"allowed\":true,\"version\":\""
                +version+"\",\"protocol\":"+protocol+"}";
    }
    private static void rejected(String json, String label) {
        test(!AccessPolicy.check("fk-1", PLAYER, 47, json).allowed, label);
    }
    public static void main(String[] args) {
        String wire = "play.example.org\0"+"127.0.0.1\0"+PLAYER.toString().replace("-","")+"\0"+JSON;
        test(ForwardingGuard.verify(wire, TOKEN), "handshake");
        test(!ForwardingGuard.verify(wire+"\0", TOKEN), "trailing field");
        test(!ForwardingGuard.verify(wire.replace("127.0.0.1",""), TOKEN), "missing address");
        test(!ForwardingGuard.verify("not forwarded", TOKEN), "not forwarded");
        test(!ForwardingGuard.verify(null, TOKEN), "null");
        test(ForwardingGuard.verifyProperties(JSON, TOKEN), "known token");
        test(!ForwardingGuard.verifyProperties(JSON, TOKEN+"x"), "wrong token");
        test(!ForwardingGuard.verifyProperties(JSON.replace(TOKEN, ""), ""), "empty");
        test(!ForwardingGuard.verifyProperties(JSON.replace(TOKEN,"example"), "example"), "short");
        test(!ForwardingGuard.verifyProperties(JSON, null), "missing");
        test(!ForwardingGuard.verifyProperties("["+PROP+","+PROP+"]", TOKEN), "duplicate token");
        test(!ForwardingGuard.verifyProperties(JSON.replace("\"value\":\""+TOKEN,"\"value\":false,\"value\":\""+TOKEN), TOKEN), "duplicate key");
        test(!ForwardingGuard.verifyProperties("[]", TOKEN), "absent");
        test(!ForwardingGuard.verifyProperties(PROP, TOKEN), "wrong type");
        test(!ForwardingGuard.verifyProperties(JSON+"!", TOKEN), "invalid JSON");
        test(!ForwardingGuard.verifyProperties(JSON.replace("fixture",new String(new char[32768]).replace('\0','a')), TOKEN), "oversize");
        test(!ForwardingGuard.verifyProperties("[null,"+PROP+"]", TOKEN), "bad shape");
        test(AccessPolicy.check("lobby",PLAYER,47,null).allowed,"lobby");
        test(!AccessPolicy.check("fk-3",PLAYER,47,grant("1.8.9",47)).allowed,"unknown slot");
        test(!AccessPolicy.check("fk-2",PLAYER,47,grant("1.8.9",47)).allowed,"wrong slot");
        test(AccessPolicy.check("fk-2",PLAYER,47,grant("1.8.9",47).replace("fk-1","fk-2")).allowed,"second slot");
        test(!AccessPolicy.check("fk-1",new UUID(0,0),47,grant("1.8.9",47)).allowed,"wrong player");
        test(!AccessPolicy.check("fk-1",null,47,grant("1.8.9",47)).allowed,"missing player");
        String[] names={"1.7.10","1.8.9","26.3","latest"};
        int[] protocols={5,47,777,777};
        for(int i=0;i<names.length;i++) {
            for(int client : new int[]{5,47,777,0,500}) {
                AccessPolicy.Decision d=AccessPolicy.check("fk-1",PLAYER,client,grant(names[i],protocols[i]));
                test(d.allowed==(client==protocols[i]), names[i]+" / "+client);
                if(!d.allowed) test(d.message.contains(i>1?"26.3":names[i]),"indicate version");
            }
        }
        rejected(null,"API down");
        rejected("not json","malformed");
        rejected("{}","missing response fields");
        rejected(grant("1.8.9",47).replace("true","false"),"out of party");
        rejected(grant("1.8.9",47).replace("true","\"true\""),"string allowed");
        rejected(grant("1.8.9",47).replace("true","false,\"allowed\":true"),"duplicate allowed");
        rejected(grant("1.8.9",47).replace(":47",":47.0"),"not integer");
        rejected(grant("1.8.9",47).replace(":47",":047"),"invalid number");
        rejected(grant("1.8.9",47).replace(":47",":4294967343"),"overflow");
        rejected(grant("1.7.10",47),"wrong expected protocol");
        rejected(grant("other",47),"unknown version");
        test(Json.parseObject(Json.write(Json.parseObject(grant("1.8.9",47)))).get("protocol").equals(47L),"roundtrip");
        System.out.println("OK: "+count+" checks, Java "+System.getProperty("java.version"));
    }
}
