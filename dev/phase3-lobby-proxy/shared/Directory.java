package shop.arcadialife.fk.edge;

import java.util.*;
import shop.arcadialife.fk.common.AccessPolicy;
import shop.arcadialife.fk.common.Json;

/** Wire v1: only plain labels from a closed vocabulary can become actions. */
final class Directory {
    enum Stage { QUEUED, PREPARING, READY, RUNNING, PAUSED, ARCHIVING }
    record Card(boolean linked,String gameCode,String version,Stage stage,String slot,Integer position,String team) {
        String action(){return (stage==Stage.READY||stage==Stage.RUNNING)?"/arcjoin "+slot:null;}
        String label(){
            if(!linked)return "Compte non lie";
            if(stage==null)return "Aucune partie";
            return switch(stage){
                case QUEUED -> position==null?"En file":"En file : #"+position;
                case PREPARING -> "Preparation";
                case READY -> "Partie prete";
                case RUNNING -> "En cours";
                case PAUSED -> "En pause";
                case ARCHIVING -> "Archivage";
            };
        }
    }
    record Status(int free,int waiting){}
    record Link(String code,long expiry){@Override public String toString(){return "Link[redacted]";}}
    static boolean slot(String s){return "fk-1".equals(s)||"fk-2".equals(s);}
    static boolean endpoint(String s,String host,int port){
        return "127.0.0.1".equals(host)&&(("fk-1".equals(s)&&port==30001)||("fk-2".equals(s)&&port==30002)||("lobby".equals(s)&&port==30000));
    }
    private static void require(boolean ok){if(!ok)throw new IllegalArgumentException("Invalid local reply");}
    private static int bounded(Object o,int min,int max){require(o instanceof Long&&(Long)o>=min&&(Long)o<=max);return ((Long)o).intValue();}
    private static Map<String,Object> parse(String json,UUID player,String... keys){
        require(json!=null&&json.length()<=4096);
        var obj=Json.parseObject(json);
        require(obj.keySet().equals(Set.of(keys))&&Long.valueOf(1).equals(obj.get("schema")));
        if(player!=null)require(player.toString().equals(obj.get("uuid")));
        return obj;
    }
    private static String text(Object o,String rule){require(o instanceof String&&((String)o).matches(rule));return (String)o;}
    private static String version(Object v){return text(v,"1[.]7[.]10|1[.]8[.]9|26[.]3");}
    static Card card(UUID player,String json){
        require(player!=null);
        var p=parse(json,player,"schema","uuid","linked","game");
        require(p.get("linked") instanceof Boolean);
        boolean linked=(boolean)p.get("linked");
        if(p.get("game")==null)return new Card(linked,null,null,null,null,null,null);
        require(linked&&p.get("game") instanceof Map<?,?>);
        var g=(Map<?,?>)p.get("game");
        require(g.keySet().equals(Set.of("gameCode","version","stage","slot","queuePosition","team")));
        String code=text(g.get("gameCode"),"[A-Z0-9]{4,16}"),version=version(g.get("version"));
        Stage stage=Stage.valueOf(text(g.get("stage"),"[A-Z_]{1,16}"));
        String slot=g.get("slot")==null?null:text(g.get("slot"),"fk-[12]");
        Integer pos=g.get("queuePosition")==null?null:bounded(g.get("queuePosition"),1,10000);
        String team=g.get("team")==null?null:text(g.get("team"),"[a-z][a-z0-9_-]{0,15}");
        require(pos==null||stage==Stage.QUEUED);
        if(stage==Stage.QUEUED||stage==Stage.PAUSED)require(slot==null);
        if(stage==Stage.READY||stage==Stage.RUNNING)require(slot!=null);
        return new Card(true,code,version,stage,slot,pos,team);
    }
    static Status status(String json){
        var s=parse(json,null,"schema","freeSlots","queueSize");
        return new Status(bounded(s.get("freeSlots"),0,2),bounded(s.get("queueSize"),0,10000));
    }
    static Link link(UUID player,String json,long now){
        require(player!=null);
        var x=parse(json,player,"schema","uuid","code","expiresAtEpochSeconds");
        String code=text(x.get("code"),"[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}");
        require(x.get("expiresAtEpochSeconds") instanceof Long);
        long end=(long)x.get("expiresAtEpochSeconds");
        require(end>now&&end<=now+600);
        return new Link(code,end);
    }
    static AccessPolicy.Decision access(String s,UUID p,int client,String json){
        if(!slot(s)||p==null)return AccessPolicy.check("",p,client,null);
        try {
            var a=parse(json,p,"schema","uuid","slot","allowed","version","protocol");
            require(s.equals(a.get("slot"))&&a.get("allowed") instanceof Boolean);
            if(Boolean.TRUE.equals(a.get("allowed")))version(a.get("version"));
            else require(a.get("version")==null&&a.get("protocol")==null);
            return AccessPolicy.check(s,p,client,json);
        } catch(RuntimeException e){return AccessPolicy.check(s,p,client,null);}
    }
}
