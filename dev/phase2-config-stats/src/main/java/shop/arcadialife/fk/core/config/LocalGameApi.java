package shop.arcadialife.fk.core.config;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import shop.arcadialife.fk.common.Json;

/**
 * Proposed phase-3 wire contract. Invoke only from a worker, never from Bukkit's tick.
 * No global HTTP settings, no proxy, no redirect, no automatic application retry.
 * On failure retain the original envelope and sequence in the caller's outbox.
 */
public final class LocalGameApi {
    public enum Event { READY, HEARTBEAT, STARTED, STATS, ENDED, PAUSED }
    interface Connector { HttpURLConnection open(URL url) throws IOException; }
    private final GameConfig config;
    private final Connector connector;

    public LocalGameApi(GameConfig config) {
        this(config,url -> (HttpURLConnection)url.openConnection(Proxy.NO_PROXY));
    }

    LocalGameApi(GameConfig config,Connector connector) {
        this.config=Objects.requireNonNull(config);
        this.connector=Objects.requireNonNull(connector);
    }

    public void send(Event event,String json) throws IOException {
        if(event==null || json==null || json.length()>65536 || json.contains(config.gameToken()))
            throw new IllegalArgumentException("Invalid envelope");
        byte[] body=json.getBytes(StandardCharsets.UTF_8);
        Map<String,Object> doc;
        try {doc=Json.parseObject(json);}
        catch(IllegalArgumentException ex){throw new IllegalArgumentException("Invalid event JSON");}
        Object sequence=doc.get("sequence");
        if (body.length>65536 || !config.gameCode.equals(doc.get("gameCode")) ||
            !(sequence instanceof Long) || (Long)sequence<0 || (Long)sequence>9007199254740991L)
            throw new IllegalArgumentException("Invalid event metadata");

        String name=event.name().toLowerCase(Locale.ROOT);
        // Never allow an endpoint supplied by an event or player.
        URL target=new URL("http://127.0.0.1:30100/v1/games/"+config.gameCode+"/"+name);
        HttpURLConnection conn=connector.open(target);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(1000);
            conn.setReadTimeout(2000);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type","application/json; charset=utf-8");
            conn.setRequestProperty("Authorization","Bearer "+config.gameToken());
            conn.setRequestProperty("Idempotency-Key",config.gameCode+":"+name+":"+sequence);
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(body.length);
            try(OutputStream out=conn.getOutputStream()) {out.write(body);}
            int status=conn.getResponseCode();
            if(status<200 || status>=300) throw new IOException("Local event rejected: HTTP "+status);
        } finally {conn.disconnect();}
    }
}