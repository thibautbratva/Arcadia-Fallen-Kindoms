package shop.arcadialife.fk.edge;
import java.util.*;
import shop.arcadialife.fk.common.Json;
public final class EdgeChecks {
 static int n;
 static void ok(boolean b){if(!b)throw new AssertionError("case "+(n+1));n++;}
 static void bad(Runnable r){try{r.run();throw new AssertionError("case "+(n+1));}catch(IllegalArgumentException expected){n++;}}
 public static void main(String[] args) {
    var u=UUID.fromString("10000000-0000-4000-8000-000000000001");
    String me="{\"schema\":1,\"uuid\":\""+u+"\",";
    var unknown=Directory.card(u,me+"\"linked\":false,\"game\":null}");
    ok(!unknown.linked()&&unknown.action()==null);
    var waiting=Directory.card(u,me+"\"linked\":true,\"game\":null}");
    ok(waiting.linked()&&waiting.action()==null);
    String player=me+"\"linked\":true,\"game\":";
    String g="{\"gameCode\":\"ABCD\",\"version\":\"1.8.9\",\"team\":\"red\",";
    String r=player+g+"\"stage\":\"READY\",\"slot\":\"fk-1\",\"queuePosition\":null}}";
    var ready=Directory.card(u,r);
    ok(ready.action().equals("/arcjoin fk-1"));
    ok(ready.version().equals("1.8.9")&&ready.team().equals("red"));
    ok(Directory.card(u,r.replace("READY","RUNNING")).action().equals(ready.action()));
    for(String phase:List.of("PREPARING","ARCHIVING")){
        ok(Directory.card(u,r.replace("READY",phase)).action()==null);
    }
    var q=player+g+"\"stage\":\"QUEUED\",\"slot\":null,\"queuePosition\":12}}";
    ok(Directory.card(u,q).position()==12&&Directory.card(u,q).action()==null);
    ok(Directory.card(u,q.replace("QUEUED","PAUSED").replace(":12",":null")).action()==null);
    ok(Directory.card(u,q.replace(":12",":null")).label().equals("En file"));
    ok(Directory.card(u,q).label().equals("En file : #12"));
    for(String broken:List.of(q.replace(":12",":0"),q.replace(":12",":10001"),r.replace("fk-1","fk-3"),r.replace("1.8.9","latest"),r.replace("READY","FINISHED"),r.replace("true","false"),r.replace("red","/op"),r.replace("ABCD","ABC"),r.replace("10000000","20000000"),r.replace("\"schema\":1","\"schema\":2"),r.replace("\"schema\":1","\"schema\":1,\"schema\":1"),r.replace("\"fk-1\"","null")))bad(()->Directory.card(u,broken));
    String ping="{\"schema\":1,\"freeSlots\":2,\"queueSize\":3}";
    ok(Directory.status(ping).free()==2&&Directory.status(ping).waiting()==3);
    bad(()->Directory.status(ping.replace(":2",":3")));
    bad(()->Directory.status(ping.replace(":3",":-1")));
    String yes=me+"\"slot\":\"fk-1\",\"allowed\":true,\"version\":\"1.8.9\",\"protocol\":47}";
    ok(Directory.access("fk-1",u,47,yes).allowed);
    ok(!Directory.access("fk-1",u,5,yes).allowed);
    ok(!Directory.access("fk-1",u,47,yes.replace("1.8.9","26.3")).allowed);
    ok(!Directory.access("fk-1",u,47,yes.replace("true","false")).allowed);
    ok(!Directory.access("fk-2",u,47,yes).allowed);
    ok(!Directory.access("fk-1",u,47,null).allowed);
    ok(!Directory.access("fk-1",u,47,yes.replace("10000000","20000000")).allowed);
    ok(!Directory.access("fk-1",u,47,yes.replace("1.8.9","latest")).allowed);
    ok(!Directory.access("fk-1",u,47,yes.replace("\"schema\":1","\"schema\":0")).allowed);
    ok(Directory.access("fk-1",u,5,yes.replace("47","5").replace("1.8.9","1.7.10")).allowed);
    ok(Directory.access("fk-1",u,777,yes.replace("47","777").replace("1.8.9","26.3")).allowed);
    String otp=me+"\"code\":\"ABCD23456H\",\"expiresAtEpochSeconds\":1500}";
    ok(!Directory.link(u,otp,1000).toString().contains("ABCD"));
    bad(()->Directory.link(u,otp,1500));
    bad(()->Directory.link(u,otp,100));
    bad(()->Directory.link(u,otp.replace("H","I"),1000));
    ok(Directory.slot("fk-2")&&!Directory.slot("fk-3")&&!Directory.slot("../")&&!Directory.slot(null));
    ok(Directory.endpoint("fk-1","127.0.0.1",30001)&&Directory.endpoint("fk-2","127.0.0.1",30002));
    ok(!Directory.endpoint("fk-1","127.0.0.1",30002)&&!Directory.endpoint("fk-1","localhost",30001));
        String key="fake_123456789012345";
        try(var lobby=new LocalWire(LocalWire.Scope.LOBBY,(path,k)->{
          if(path.equals("/v1/lobby/players/"+u)&&k==null)return q;
          if(path.equals("/v1/lobby/players/"+u+"/link")&&key.equals(k))return otp.replace("1500",Long.toString(java.time.Instant.now().getEpochSecond()+500));
          throw new AssertionError("lobby crossed scope");
        });var proxy=new LocalWire(LocalWire.Scope.PROXY,(path,k)->{
          if(k!=null)throw new AssertionError("GET key");
          if(path.equals("/v1/proxy/slots/fk-1/players/"+u))return yes;
          if(path.equals("/v1/proxy/status"))return ping;
          throw new java.io.IOException();
        })){
            ok(!lobby.access("fk-1",u,47).join().allowed);
            ok(lobby.card(u).join().position()==12);
            ok(lobby.link(u,key).join().code().equals("ABCD23456H"));
            ok(lobby.link(u,"bad").isCompletedExceptionally());
            ok(proxy.card(u).isCompletedExceptionally());
            ok(proxy.status().join().free()==2);
            ok(proxy.access("fk-1",u,47).join().allowed);
            ok(!proxy.access("fk-2",u,47).join().allowed);
            ok(!proxy.access("../",u,47).join().allowed);
            ok(!proxy.access("fk-1",u,5).join().allowed);
        }
    System.out.println("PASS "+n+" edge checks (strict JSON, queue, version, MOTD, link, grants)");
 }
}
