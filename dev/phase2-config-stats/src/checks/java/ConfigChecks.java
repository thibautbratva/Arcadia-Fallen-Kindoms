import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.stats.StatsBook;
import shop.arcadialife.fk.common.Json;

public final class ConfigChecks {
    static int checks;
    static String source;
    static void check(boolean ok) {
        if (!ok) throw new AssertionError("case " + (checks+1));
        checks++;
    }
    static void reject(Runnable op) {
        try { op.run(); } catch (IllegalArgumentException expected) {
            check(!expected.getMessage().contains("MOCK_ONLY")); return;
        }
        throw new AssertionError("Expected validation failure: case " + (checks+1));
    }
    static String replace(String find,String replacement){
        if(!source.contains(find)) throw new AssertionError("fixture does not contain "+find);
        return source.replace(find,replacement);
    }
    static void invalid(String find,String replacement){reject(()->GameConfig.parse(replace(find,replacement)));}
    public static void main(String[] args) throws IOException {
        Path path=Paths.get("fixtures/game.example.json");
        GameConfig c=GameConfig.read(path);
        source=new String(Files.readAllBytes(path),"UTF-8");
        check(c.teams.size()==2 && c.roster.size()==3 && c.teams.get("blue").x==150);
        check(c.roster.get(c.host).equals("red") && c.pvpDay==2 && !c.mode17 && c.allowTnt);
        check(c.daySeconds==1200 && c.captureSeconds==90 && c.vehicleBuffer==2);
        check(!c.toString().contains("MOCK_ONLY"));
        check(GameConfig.parse(replace("1.8.9","1.7.10").replace("\"mode17\": false","\"mode17\": true")).mode17);
        check(GameConfig.parse(replace("1.8.9","26.3")).version.equals("26.3"));
        check(GameConfig.parse(replace("\"paid\": false","\"paid\": true").replace("7200","21600")).paid);
        invalid("1.8.9","1.8.8"); invalid("1.8.9","1.7.10"); invalid("\"paid\": false","\"paid\": \"false\"");
        invalid("\"schema\": 1","\"schema\": 1,\"schema\": 1"); invalid("\"schema\": 1","\"schema\": 2");
        invalid("\"schema\": 1","\"schema\": 1,\"admin\": true"); invalid("\"pvpDay\": 2","\"pvpDay\": 4");
        invalid("\"daySeconds\": 1200","\"daySeconds\": 0"); invalid("7200","7201"); invalid("7200","4294967297");
        invalid("7200","7200.0"); invalid("7200","7e999"); invalid("90,","0,");
        invalid("000000000003","000000000002"); invalid("000000000003","3"); invalid("000000000003","000000000001");
        invalid("-150","-490"); invalid("-150","117"); invalid("\"radius\": 16","\"radius\": 0");
        invalid("\"red\"","\"blue\""); invalid("\"RED\"","\"BLUE\""); invalid("\"RED\"","\"BLINK\"");
        invalid("\"world\": \"world\"","\"world\": \"../evil\""); invalid("127.0.0.1","localhost");
        invalid("127.0.0.1","127.0.0.1@invalid.org"); invalid("30100","30101");
        invalid("MOCK_ONLY","MOCK_ONLY\\n"); invalid("MOCK_ONLY_NOT_A_REAL_TOKEN_1234567890","tiny");
        invalid("FK7KQ2","../FK7KQ2"); invalid("FK7KQ2","FK7KQ2\\u0000");
        reject(()->GameConfig.parse(source+" nonJSON"));
        reject(()->GameConfig.parse(String.join("", Collections.nCopies(100,source))));
        reject(()->GameConfig.parse(source.replaceFirst("000000000001","000000000099")));
        try { c.roster.clear(); throw new AssertionError(); } catch(UnsupportedOperationException ok){ checks++; }
        try { c.teams.get("blue").members.clear(); throw new AssertionError(); } catch(UnsupportedOperationException ok){ checks++; }
        StatsBook s=new StatsBook(c); UUID p=c.host;
        s.kill(p); s.death(p); s.damage(p,2.25); s.damage(p,0.5); s.place(p);
        s.breakBlock(p,true); s.breakBlock(p,false); s.play(p,35); s.assault(p,false); s.assault(p,true);
        reject(()->s.damage(p,Double.NaN)); reject(()->s.damage(p,Double.POSITIVE_INFINITY));
        reject(()->s.damage(p,-0.5)); reject(()->s.play(p,-1)); reject(()->s.play(p,c.maxSeconds));
        reject(()->s.kill(new UUID(0,0))); reject(()->s.snapshot(-1,false,null));
        reject(()->s.snapshot(1,false,"red")); reject(()->s.snapshot(1,true,"unknown"));
        String interim=s.snapshot(1,false,null);
        check(!interim.contains("MOCK_ONLY") && !interim.contains("http:"));
        check(interim.equals(s.snapshot(1,false,null)));
        Map<String,Object> doc=Json.parseObject(s.snapshot(2,true,"red"));
        List<?> entries=(List<?>)doc.get("players");
        check(entries.size()==3 && "red".equals(doc.get("winnerTeam")));
        Map<?,?> row=(Map<?,?>)entries.get(0);
        check(row.get("uuid").equals(p.toString()) && row.get("team").equals("red"));
        for(String key:Arrays.asList("kills","deaths","blocksPlaced","ores"))check(Long.valueOf(1).equals(row.get(key)));
        check(row.get("damage").equals(2.75) && row.get("playSeconds").equals(35L));
        check(row.get("blocksBroken").equals(2L) && row.get("assaults").equals(2L));
        check(Boolean.TRUE.equals(row.get("finalCapture")) && Boolean.TRUE.equals(row.get("won")));
        Map<?,?> other=(Map<?,?>)entries.get(2);
        check(Boolean.FALSE.equals(other.get("won")) && other.get("kills").equals(0L));
        reject(()->s.assault(p,true));
        reject(()->s.snapshot(3,true,"blue"));
        Map<UUID,String> revised=new LinkedHashMap<>(c.roster);
        revised.put(c.host,"blue");
        StatsBook changed=new StatsBook(c,revised);
        revised.clear();
        check(changed.snapshot(1,false,null).contains("\"uuid\":\""+p+"\",\"team\":\"blue\""));
        reject(()->new StatsBook(c,revised));
        Map<String,Object> mutable=Json.parseObject(source);
        List<?> teamList=(List<?>)mutable.get("teams");
        mutable.put("teams",teamList.subList(0,1));
        reject(()->GameConfig.parse(Json.write(mutable)));
        mutable.put("teams",teamList);
        Map<String,Object> red=Json.parseObject(Json.write(teamList.get(0)));
        List<Object> many=new ArrayList<>(Arrays.asList(c.host.toString()));
        for(int i=1;i<=7;i++)many.add(new UUID(0,i).toString());
        red.put("members",many);
        mutable.put("teams",Arrays.asList(red,teamList.get(1)));
        reject(()->GameConfig.parse(Json.write(mutable)));
        mutable.put("paid",true);
        check(GameConfig.parse(Json.write(mutable)).roster.size()==9);
        for(int i=8;i<=15;i++)many.add(new UUID(0,i).toString());
        reject(()->GameConfig.parse(Json.write(mutable)));
        invalid("\"captureSeconds\": 90","\"captureSeconds\": 7400");
        invalid("\"y\": 72","\"y\": -20");
        check(GameConfig.parse(replace("\"y\": 72","\"y\": -20").replace("1.8.9","26.3")).teams.get("red").y==-20);
        invalid("\"allowTnt\": true","\"allowTnt\": 1");
        invalid("\"vehicleBuffer\": 2","\"vehicleBuffer\": -1");
        invalid("\"schema\": 1","\"schema\": 1,\"resume\": {}");
        invalid("\"token\":","\"token\": \"abc\", \"token\":");
        invalid("\"url\":","\"url\": \"http://127.0.0.1:30100\", \"url\":");
        check(s.snapshot(3,true,"red").contains("\"sequence\":3"));
        System.out.println("PASS "+checks+" config/stats checks; Java "+System.getProperty("java.version"));
    }
}