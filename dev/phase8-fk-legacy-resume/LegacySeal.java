package shop.arcadialife.fk.platform;
import java.nio.file.*;
import java.util.UUID; import java.util.Collections;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.pause.PauseStore;

/** Standalone command for a supervisor that has already verified the physical archive. */
public final class LegacySeal { private static final String PENDING=String.join("", Collections.nCopies(64,"a")); private static void need(boolean ok,String message){if(!ok)throw new IllegalArgumentException(message);}
    public static void main(String[] args) throws Exception {
        if(args.length==7&&"--check-negatives".equals(args[0])){
            GameConfig config=GameConfig.read(Paths.get(args[1]));Path root=Paths.get(args[2]);
            String digest=args[3], nonce=args[4];long to=Long.parseLong(args[5]), floor=Long.parseLong(args[6]);
            LegacyMarker.open(root,config,digest,nonce,to,floor);
            refuse(()->LegacyMarker.open(root,config,flip(digest),nonce,to,floor));
            refuse(()->LegacyMarker.open(root,config,digest,flip(nonce),to,floor));
            refuse(()->LegacyMarker.open(root,config,digest,nonce,to+1,floor));
            refuse(()->LegacyMarker.open(root,config,digest,nonce,to,to-1));
            System.out.println("PASS marker: correct accepted; wrong hash, nonce, target and consumed source rejected");
            return;
        }
        if(args.length!=6)throw new IllegalArgumentException("Expected config, pending dir, sealed dir, checkpoint id, generation, world SHA");
        Path config=Paths.get(args[0]).toRealPath(),from=Paths.get(args[1]).toRealPath(),to=Paths.get(args[2]).toRealPath();
        need("checkpoint".equals(from.getFileName().toString())&&from.getParent().equals(config.getParent())&&
                          to.getParent().equals(config.getParent().getParent())&&!to.equals(from)&&!to.equals(config.getParent()),"unsafe seal paths");
        GameConfig g=GameConfig.read(config);
        UUID id=UUID.fromString(args[3]);long generation=Long.parseLong(args[4]);String digest=args[5];
        need(!digest.equals(PENDING),"world manifest digest not sealed");
        PauseStore.State pending=new PauseStore(from).load(g,new PauseStore.Receipt(id,generation,PENDING));
        PauseStore out=new PauseStore(to);PauseStore.Receipt sealed=new PauseStore.Receipt(id,generation,digest);
        need(out.save(sealed,pending).created,"already sealed");
        PauseStore.State result=out.load(g,sealed);
        need(result.statsJson.equals(pending.statsJson)&&result.elapsedSeconds==pending.elapsedSeconds&&
                          result.roster.equals(pending.roster)&&result.scores.equals(pending.scores),"sealed stats differ");
        System.out.println("PASS checkpoint sealed generation="+generation+" elapsed="+result.elapsedSeconds);
    }
    private static String flip(String x){return (x.charAt(0)=='a'?'b':'a')+x.substring(1);}
    private interface Checked {void run() throws Exception;}
    private static void refuse(Checked f)throws Exception{try{f.run();}catch(IllegalArgumentException ex){return;}throw new IllegalStateException("mismatched lineage admitted");}
}
