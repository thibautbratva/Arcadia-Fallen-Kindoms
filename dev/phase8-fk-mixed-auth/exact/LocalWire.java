package shop.arcadialife.fk.edge;

import java.io.*;
import java.util.*;
import java.net.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.concurrent.*;
import shop.arcadialife.fk.common.AccessPolicy;

/** Read-only lobby and proxy lookups, plus an idempotent link-code request. No listener. */
final class LocalWire implements AutoCloseable {
    enum Scope { LOBBY, PROXY }
    static final class Limit extends IOException {
        final long seconds;
        Limit(long delay){super("Request throttled");seconds=delay;}
    }
    interface Transport {String request(String route,String key) throws IOException;}
    private final Scope role;
    private final Transport wire;
    private final ThreadPoolExecutor executor=new ThreadPoolExecutor(2,3,15L,TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(24),r->{Thread t=new Thread(r,"ArcadiaFK-local");t.setDaemon(true);return t;});
    LocalWire(Scope role,Transport transport){this.role=role;this.wire=Objects.requireNonNull(transport);}
    static LocalWire configured(Scope role){
        if(!Boolean.getBoolean("arcadia.edge.enabled"))return null;
        String t=System.getenv("ARCADIA_MIXED_"+role.name()+"_BEARER");
        if(t==null||!t.matches("[A-Za-z0-9_-]{32,128}"))return null;
        return new LocalWire(role,(path,key)->http(path,key,t));
    }
    private static String http(String path,String key,String token)throws IOException {
        URL url=URI.create("http://127.0.0.1:30100"+path).toURL();
        HttpURLConnection c=(HttpURLConnection)url.openConnection(Proxy.NO_PROXY);
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(600); c.setReadTimeout(1000);
            c.setUseCaches(false);
            c.setRequestMethod(key==null?"GET":"POST");
            c.setRequestProperty("Accept","application/json");
            c.setRequestProperty("Authorization","Bearer "+token);
            if(key!=null) {
                c.setRequestProperty("Idempotency-Key",key);
                c.setDoOutput(true);c.setFixedLengthStreamingMode(0);
                try(OutputStream out=c.getOutputStream()){out.flush();}
            }
            int status=c.getResponseCode();
            if(status==429)throw new Limit(Math.max(1,c.getHeaderFieldInt("Retry-After",60)));
            if(status!=(key==null?200:201)||c.getContentLengthLong()>4096)throw new IOException("local service unavailable");
            String type=c.getContentType();
            if(type==null||!"application/json".equalsIgnoreCase(type.split(";",2)[0].trim()))throw new IOException("unexpected media type");
            try(InputStream in=c.getInputStream()){
                byte[] raw=in.readNBytes(4097);
                if(raw.length>4096)throw new IOException("oversize response");
                return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(raw)).toString();
            }
        }finally{c.disconnect();}
    }
    private <T> CompletableFuture<T> task(Scope expected,Callable<T> work){
        if(role!=expected)return CompletableFuture.failedFuture(new IllegalStateException("wrong scope"));
        try {
            return CompletableFuture.supplyAsync(()->{
                try{return work.call();}catch(Exception x){throw new CompletionException(x);}
            },executor).orTimeout(2300,TimeUnit.MILLISECONDS);
        } catch(RejectedExecutionException e){return CompletableFuture.failedFuture(e);}
    }
    CompletableFuture<Directory.Card> card(UUID player){
        Objects.requireNonNull(player);
        return task(Scope.LOBBY,()->Directory.card(player,wire.request("/v1/lobby/players/"+player,null)));
    }
    CompletableFuture<Directory.Link> link(UUID player,String key){
        Objects.requireNonNull(player);
        if(key==null||!key.matches("[A-Za-z0-9_-]{16,64}"))return CompletableFuture.failedFuture(new IllegalArgumentException("Invalid idempotency key"));
        return task(Scope.LOBBY,()->Directory.link(player,wire.request("/v1/lobby/players/"+player+"/link",key),Instant.now().getEpochSecond()));
    }
    CompletableFuture<Directory.Status> status(){return task(Scope.PROXY,()->Directory.status(wire.request("/v1/proxy/status",null)));}
    CompletableFuture<AccessPolicy.Decision> access(String slot,UUID id,int client){
        var denied=Directory.access(slot,id,client,null);
        if(!Directory.slot(slot)||id==null)return CompletableFuture.completedFuture(denied);
        return task(Scope.PROXY,()->Directory.access(slot,id,client,wire.request("/v1/proxy/slots/"+slot+"/players/"+id,null)))
            .exceptionally(e->denied);
    }
    public void close(){executor.shutdownNow();}
}


