package shop.arcadialife.fk.platform;
import java.nio.file.*;
import java.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.bukkit.Bukkit;
import org.bukkit.command.CommandSender;
import org.bukkit.World;
import shop.arcadialife.fk.core.binding.FkBinding; import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.rules.Match;
import shop.arcadialife.fk.core.pause.PauseStore;
import shop.arcadialife.fk.platform.GameBinding.*;

final class PauseBridge {
    private static PauseBridge instance;
    private static final long GENERATION=Long.parseLong(System.getProperty("arcadia.fixture.generation","0"));
    private static final String PENDING="a".repeat(64);
    private final SlotPlugin plugin;
    private final FkBinding fk;
    private final GameConfig game;
    private final Path checkpoint;
    private final String nonce;
    private UUID request;
    private String ack;
    private PauseBridge(SlotPlugin p,FkBinding f,GameConfig g,Path c,String n){
        plugin=p;fk=f;game=g;checkpoint=c;nonce=n;
    }
    static void need(boolean b,String label){if(!b)throw new IllegalStateException(label);}
    static GameBinding open(SlotPlugin plugin,GameBinding.Factory provider,Path config) throws Exception {
        need(Bukkit.isPrimaryThread()&&Bukkit.getPort()==35881&&"127.0.0.1".equals(Bukkit.getIp())&&Boolean.getBoolean("arcadia.qa.pauseBridge"),"isolated test only");
        GameConfig g=GameConfig.read(config);
        need(g.paid&&"FK7KQ2".equals(g.gameCode)&&"26.3".equals(g.version),"synthetic match required");
        String nonce=System.getProperty("arcadia.generationNonce","");
        need(nonce.matches("[a-f0-9]{32}")&&System.getProperty("arcadia.fixture.generation","").matches("[1-9][0-9]{0,8}"),"missing synthetic lease");
        FkBinding f=(FkBinding)provider.open(config,false);
        need(f.command(g.host,Command.START,null,null),"fixture start");
        UUID blue=g.teams.get("blue").members.iterator().next();
        f.position(g.host,new Point("world","NORMAL",-150,72,40));
        f.position(blue,new Point("world","NORMAL",150,69,40));
        for(int i=0;i<g.daySeconds*3;i++)f.tick();
        f.onDeath(blue,g.host);
        instance=new PauseBridge(plugin,f,g,config.getParent().resolve("checkpoint"),nonce);
        plugin.getLogger().info("FK_PAUSE_BRIDGE_READY generation="+GENERATION+" pid="+ProcessHandle.current().pid());
        return f;
    }
    static boolean command(CommandSender sender,String[] args){
        if(instance==null||!Bukkit.isPrimaryThread()||sender!=Bukkit.getConsoleSender())return true;
        instance.accept(args);
        return true;
    }
    private void reject(){plugin.getLogger().warning("FK_PAUSE_REJECTED");}
    private void accept(String[] args) {
        if(args.length!=2||!args[0].matches("[a-f0-9]{32}")||
           !MessageDigest.isEqual(args[0].getBytes(StandardCharsets.US_ASCII),nonce.getBytes(StandardCharsets.US_ASCII))||
           !args[1].matches("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")){reject();return;}
        UUID wanted=UUID.fromString(args[1]);
        if(wanted.equals(new UUID(0,0))||(request!=null&&!request.equals(wanted))){reject();return;}
        if(request!=null){if(ack!=null)plugin.getLogger().info(ack);return;}
        request=wanted;
        try{
            need(fk.command(game.host,Command.PAUSE,null,null),"pause command refused by real binding");
            Match.Checkpoint paused=fk.checkpoint();
            need("PAUSED".equals(fk.stateName())&&paused.elapsedSeconds>=3600&&paused.scores.get("red")==1,"not actually paused");
            String stats=fk.snapshot(4);
            PauseStore.State data=PauseStore.State.create(game,paused.elapsedSeconds,paused.roster,paused.eliminated,paused.scores,
                Collections.<PauseStore.Capture>emptyList(),stats);
            PauseStore store=new PauseStore(checkpoint);
            PauseStore.Receipt provisional=new PauseStore.Receipt(request,GENERATION,PENDING);
            need(store.save(provisional,data).created,"already persisted");
            PauseStore.State onDisk=store.load(game,provisional);
            need(onDisk.elapsedSeconds==paused.elapsedSeconds&&onDisk.statsSequence==4,"checkpoint readback mismatch");
            Bukkit.savePlayers();
            for(World world:Bukkit.getWorlds())world.save();
            Bukkit.getScheduler().runTaskLater(plugin,()->{
                need(Bukkit.isPrimaryThread()&&"PAUSED".equals(fk.stateName())&&fk.elapsedSeconds()==paused.elapsedSeconds,"pause advanced after scheduled ticks");
                ack="FK_PAUSE_ACK request="+wanted+" generation="+GENERATION+" pid="+ProcessHandle.current().pid()+" elapsed="+paused.elapsedSeconds+" frozenTicks=45";
                plugin.getLogger().info(ack);
            },45L);
        }catch(Exception e){plugin.getLogger().severe("FK_PAUSE_INVALID "+e.getClass().getSimpleName());}
    }
}