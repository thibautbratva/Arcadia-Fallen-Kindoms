package shop.arcadialife.fk.core.config;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Paths;
import java.util.*;
import shop.arcadialife.fk.core.stats.StatsBook;
import shop.arcadialife.fk.common.Json;

public final class ApiChecks {
    private static int count;
    private static void ok(boolean v) {
        if(!v) throw new AssertionError("case "+(count+1));
        count++;
    }
    private static final class Fake extends HttpURLConnection {
        final ByteArrayOutputStream data=new ByteArrayOutputStream();
        boolean closed;
        int code=204;
        Fake(URL endpoint) { super(endpoint); }
        @Override public void connect(){throw new AssertionError("no sockets");}
        @Override public void disconnect(){closed=true;}
        @Override public boolean usingProxy(){return false;}
        @Override public OutputStream getOutputStream(){return data;}
        @Override public int getResponseCode(){return code;}
    }
    public static void main(String[] args) throws IOException {
        GameConfig config=GameConfig.read(Paths.get("fixtures/game.example.json"));
        List<Fake> requests=new ArrayList<>();
        LocalGameApi client=new LocalGameApi(config, url->{
            Fake fake=new Fake(url);
            requests.add(fake);
            return fake;
        });
        String stats=new StatsBook(config).snapshot(1,false,null);
        client.send(LocalGameApi.Event.STATS,stats);
        Fake f=requests.get(0);
        ok(f.closed && f.getDoOutput() && !f.getUseCaches() && !f.getInstanceFollowRedirects());
        ok(f.getConnectTimeout()>0 && f.getReadTimeout()>0 && f.getRequestMethod().equals("POST"));
        ok(f.getURL().toString().equals("http://127.0.0.1:30100/v1/games/FK7KQ2/stats"));
        ok(("Bearer "+config.gameToken()).equals(f.getRequestProperty("Authorization")));
        ok(f.getRequestProperty("Idempotency-Key").equals("FK7KQ2:stats:1"));
        ok(Arrays.equals(f.data.toByteArray(),stats.getBytes(StandardCharsets.UTF_8)));
        for(int code:new int[]{301,307,401,409,429,500}) {
            LocalGameApi fail=new LocalGameApi(config,url->{
                Fake fake=new Fake(url); fake.code=code; requests.add(fake); return fake;
            });
            int before=requests.size();
            try { fail.send(LocalGameApi.Event.STATS,stats); throw new AssertionError("status"); }
            catch(IOException expected) {
                ok(!expected.getMessage().contains(config.gameToken()));
                ok(requests.size()==before+1 && requests.get(before).closed);
            }
        }
        for(String bad:new String[]{"{}",stats.replace("FK7KQ2","FK7KQ3"),stats.replace("\"sequence\":1","\"sequence\":-1"),
                              stats.replace("\"sequence\":1","\"sequence\":\"1\""),stats+config.gameToken()}) {
            int before=requests.size();
            try { client.send(LocalGameApi.Event.STATS,bad); throw new AssertionError("invalid payload"); }
            catch(IllegalArgumentException expected){ok(requests.size()==before);}
        }
        for(LocalGameApi.Event e:LocalGameApi.Event.values()){
            String payload=e==LocalGameApi.Event.STATS ? stats : "{\"gameCode\":\"FK7KQ2\",\"sequence\":23}";
            client.send(e,payload);
            ok(requests.get(requests.size()-1).getURL().getPath().endsWith("/"+e.name().toLowerCase(Locale.ROOT)));
        }
        System.out.println("PASS "+count+" HTTP adapter checks; no sockets");
    }
}