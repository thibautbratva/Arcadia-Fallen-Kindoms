package shop.arcadialife.fk.platform;
import java.nio.file.*;
import java.util.*;
import java.security.*;
import java.io.*;
import java.nio.*;
import java.nio.charset.*;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.pause.PauseStore;
import shop.arcadialife.fk.common.Json;

final class LegacyMarker {
    static final class Verified { final PauseStore.Receipt receipt; final PauseStore.State state; Verified(PauseStore.Receipt r,PauseStore.State s){receipt=r;state=s;} }
    static String sha(byte[] b) {
        try{StringBuilder hex=new StringBuilder();for(byte v:MessageDigest.getInstance("SHA-256").digest(b))hex.append(String.format(Locale.ROOT,"%02x",v & 255));return hex.toString();}
        catch(NoSuchAlgorithmException e){throw new AssertionError(e);}
    }
    static void need(boolean ok,String label) {if(!ok)throw new IllegalArgumentException(label);}
    static byte[] read(Path file,int max) throws IOException {
        need(Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS)&&file.equals(file.toRealPath()),"unsafe restore marker or seal");
        try(InputStream in=Files.newInputStream(file,LinkOption.NOFOLLOW_LINKS)) {
            ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] part=new byte[4096];for(int n;(n=in.read(part))!=-1;){need(out.size()+n<=max,"restore file size");out.write(part,0,n);}byte[] b=out.toByteArray();
            need(b.length>0&&b.length<=max,"restore file size");
            return b;
        }
    }
    static String str(Map<?,?> m,String field,String re) {
        Object v=m.get(field);need(v instanceof String&&((String)v).matches(re),"invalid "+field);return (String)v;
    }
    static long gen(Map<?,?> m,String field){
        Object v=m.get(field);need(v instanceof Number,"invalid "+field);
        String n=v.toString();need(n.matches("[1-9][0-9]{0,15}"),"invalid "+field);
        long g=Long.parseLong(n);need(g<=9007199254740991L,"invalid "+field);return g;
    }
    static Verified open(Path root,GameConfig g,String markerSha,String nonce,long target,long consumed) throws IOException {
        need(root.equals(root.toRealPath())&&Files.isDirectory(root,LinkOption.NOFOLLOW_LINKS),"unsafe checkpoint directory");
        byte[] raw=read(root.resolve("restore-receipt.json"),8192);
        need(markerSha.matches("[a-f0-9]{64}")&&sha(raw).equals(markerSha),"unverified restore marker hash");
        String text=StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(raw)).toString();
        need(Json.parse(text) instanceof Map<?,?>,"invalid restore marker");
        Map<?,?> m=(Map<?,?>)Json.parse(text);
        need(m.keySet().equals(new HashSet<String>(Arrays.asList("id","gameCode","generation","version","map","identity","sha256","pauseSha256","targetGeneration","nonce"))),"restore marker schema");
        String game=str(m,"gameCode","[A-Z0-9]{4,16}"), map=str(m,"map","[a-zA-Z0-9_-]{1,64}");
        long source=gen(m,"generation");
        need(g.gameCode.equals(game)&&g.mapId.equals(map)&&("1.7.10".equals(g.version)||"1.8.9".equals(g.version))&&g.version.equals(m.get("version")),"wrong game, map or version");
        need(nonce.matches("[a-f0-9]{32}")&&nonce.equals(m.get("nonce"))&&target==gen(m,"targetGeneration"),"wrong target lease");
        need(source>consumed&&source<target&&m.get("identity").equals(game+"_GENERATION_"+source),"stale or replayed source generation");
        UUID id=UUID.fromString(str(m,"id","[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"));
        String world=str(m,"sha256","[a-f0-9]{64}"), sealed=str(m,"pauseSha256","[a-f0-9]{64}");
        need(sha(read(root.resolve(game+"-"+id+".pause.json"),2*1024*1024)).equals(sealed),"pause digest mismatch");
        PauseStore.Receipt receipt=new PauseStore.Receipt(id,source,world);
        return new Verified(receipt,new PauseStore(root).load(g,receipt));
    }
}