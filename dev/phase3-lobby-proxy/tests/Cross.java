package shop.arcadialife.fk.edge;

import java.util.UUID;
import java.nio.file.Files;
import java.nio.file.Path;
import shop.arcadialife.fk.common.Json;

public final class Cross {
    public static void main(String[] args)throws Exception{
        var wire=Json.parseObject(Files.readString(Path.of(args[0])));
        if(!Long.valueOf(1).equals(wire.get("schema")))throw new AssertionError("contract");
        var user=UUID.fromString("30000000-0000-4000-8000-000000000001");
        try(var lobby=new LocalWire(LocalWire.Scope.LOBBY,(path,key)->{
            if(!path.equals("/v1/lobby/players/"+user)||key!=null)throw new AssertionError("lobby GET");
            return Json.write(wire.get("lobby"));
        });var proxy=new LocalWire(LocalWire.Scope.PROXY,(path,key)->{
            if(key!=null)throw new AssertionError("GET key");
            if(path.equals("/v1/proxy/status"))return Json.write(wire.get("proxyStatus"));
            if(path.equals("/v1/proxy/slots/fk-1/players/"+user))return Json.write(wire.get("proxyGrant"));
            throw new AssertionError("proxy GET");
        })){
            var card=lobby.card(user).join();
            if(!"FKTEST01".equals(card.gameCode())||!"/arcjoin fk-1".equals(card.action())
              ||!"1.8.9".equals(card.version())||!"red".equals(card.team())||!"Partie prete".equals(card.label()))
                throw new AssertionError("lobby card");
            var status=proxy.status().join();
            if(status.free()!=1||status.waiting()!=0)throw new AssertionError("status");
            var accepted=proxy.access(card.slot(),user,47).join();
            if(!accepted.allowed)throw new AssertionError("backend grant");
            for(int other:new int[]{5,777}) {
                var denied=proxy.access(card.slot(),user,other).join();
                if(denied.allowed||!denied.message.contains("1.8.9"))throw new AssertionError("client mismatch");
            }
            System.out.println("PASS Node -> Java fixture: FKTEST01 / red / READY / 1.8.9 / 1 slot free / no queue / client 47 allowed, 5 and 777 refused");
        }
    }
}
