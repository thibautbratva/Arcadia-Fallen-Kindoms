package shop.arcadialife.fk.platform;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import org.bukkit.Bukkit;
import org.bukkit.World;
import org.bukkit.command.CommandSender;
import shop.arcadialife.fk.core.binding.FkBinding;
import shop.arcadialife.fk.core.binding.FkFactory;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.pause.PauseStore;
import shop.arcadialife.fk.core.rules.Match;
import shop.arcadialife.fk.platform.GameBinding.Command;

/** Opt-in private legacy slot control. Only the local supervisor console can checkpoint. */
final class LegacyResume {
    static final String PENDING=String.join("", Collections.nCopies(64,"a"));
    private final SlotPlugin plugin;
    private final FkBinding game;
    private final GameConfig config;
    private final Path checkpoint;
    private final String nonce;
    private final long generation, sequence;
    private UUID request;
    private String ack;

    private LegacyResume(SlotPlugin plugin,FkBinding game,GameConfig config,Path checkpoint,String nonce,long generation,long sequence) {
        this.plugin=plugin;this.game=game;this.config=config;this.checkpoint=checkpoint;this.nonce=nonce;
        this.generation=generation;this.sequence=sequence;
    }
    static void need(boolean ok,String message) { if(!ok)throw new IllegalArgumentException(message); }
    static long number(String key,long min) {
        String text=System.getProperty(key,"");
        need(text.matches("0|[1-9][0-9]{0,15}"),"invalid lease number");
        long n=Long.parseLong(text);
        need(n>=min && n<=9007199254740991L,"invalid lease number");
        return n;
    }
    static LegacyResume open(SlotPlugin p,GameBinding.Factory provider,Path configPath) throws IOException {
        need(Bukkit.isPrimaryThread()&&"127.0.0.1".equals(Bukkit.getIp()),"private main thread only");
        need(provider instanceof FkFactory,"unknown binding");
        FkFactory factory=(FkFactory)provider;
        GameConfig g=GameConfig.read(configPath);
        need(g.paid && ("1.7.10".equals(g.version)||"1.8.9".equals(g.version)),"checkpoint unavailable for this slot");
        String nonce=System.getProperty("arcadia.generationNonce","");
        need(nonce.matches("[a-f0-9]{32}"),"missing lease nonce");
        long generation=number("arcadia.checkpoint.generation",1), floor=number("arcadia.checkpoint.consumed",0);
        need(floor<generation,"stale target generation");
        Path checkpoint=configPath.getParent().resolve("checkpoint");
        need(Files.isDirectory(checkpoint,LinkOption.NOFOLLOW_LINKS)&&checkpoint.toRealPath().equals(checkpoint),"private checkpoint required");
        String marker=System.getProperty("arcadia.restore.markerSha256","");
        FkBinding game;
        long sequence;
        boolean newGame=Boolean.getBoolean("arcadia.checkpoint.newGame");
        if(!marker.isEmpty()){
            need(!newGame,"mixed initial and restore flags");
            LegacyMarker.Verified opened=LegacyMarker.open(checkpoint,g,marker,nonce,generation,floor);
            PauseStore.State v=opened.state;
            List<Match.Capture> captures=new ArrayList<>();
            for(PauseStore.Capture c:v.captures)captures.add(new Match.Capture(c.player,c.attacker,c.target,c.second));
            Match.Checkpoint cp=new Match.Checkpoint(Match.State.PAUSED,v.elapsedSeconds,v.roster,v.eliminated,v.scores,captures);
            game=factory.bindPaused(g,true,cp,v.statsJson,opened.receipt.generation,floor,v.statsSequence);
            need("PAUSED".equals(game.stateName())&&game.elapsedSeconds()==v.elapsedSeconds,"restored pause not frozen");
            sequence=Math.addExact(v.statsSequence,1);
            p.getLogger().info("FK_CHECKPOINT_RESTORED generation="+opened.receipt.generation+" target="+generation+" elapsed="+v.elapsedSeconds+" statsSequence="+v.statsSequence+" statsSha256="+LegacyMarker.sha(v.statsJson.getBytes(StandardCharsets.UTF_8)));
        }else{
            // A noninitial generation is never allowed to start a fresh match accidentally.
            need(newGame&&floor==0&&Files.notExists(checkpoint.resolve("restore-receipt.json"),LinkOption.NOFOLLOW_LINKS),"verified restore marker or explicit fresh lease required");
            try(DirectoryStream<Path> old=Files.newDirectoryStream(checkpoint,"*.pause.json")){ need(!old.iterator().hasNext(),"fresh lease has old checkpoint"); }
            game=factory.open(configPath,true);
            sequence=1;
        }
        return new LegacyResume(p,game,g,checkpoint,nonce,generation,sequence);
    }
    FkBinding binding(){return game;}
    boolean frozenForShutdown(){return request!=null;}
    boolean control(CommandSender sender,String[] args){
        if(sender!=Bukkit.getConsoleSender()||!Bukkit.isPrimaryThread()){
            sender.sendMessage("ArcadiaFK : commande indisponible.");return true;
        }
        if(args.length<2||!args[1].matches("[a-f0-9]{32}")||
           !MessageDigest.isEqual(args[1].getBytes(StandardCharsets.US_ASCII),nonce.getBytes(StandardCharsets.US_ASCII))){
            reject();return true;
        }
        if(args.length==2&&"status".equals(args[0])){
            plugin.getLogger().info("FK_CHECKPOINT_STATUS state="+game.stateName()+" elapsed="+game.elapsedSeconds());return true;
        }
        if(args.length!=3||!"pause".equals(args[0])||!args[2].matches("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")){
            reject();return true;
        }
        UUID id=UUID.fromString(args[2]);
        if(id.equals(new UUID(0,0))||(request!=null&&!request.equals(id))){reject();return true;}
        if(request!=null){if(ack!=null)plugin.getLogger().info(ack);return true;}
        String status=game.stateName();
        if(!"PAUSED".equals(status)&&!"RUNNING".equals(status)){reject();return true;}
        if("RUNNING".equals(status)&&!game.command(config.host,Command.PAUSE,null,null)){reject();return true;}
        request=id;
        try{
            Match.Checkpoint cp=game.checkpoint();
            String stats=game.snapshot(sequence);
            List<PauseStore.Capture> captures=new ArrayList<>();
            for(Match.Capture c:cp.captures)captures.add(new PauseStore.Capture(c.player,c.attacker,c.target,c.second));
            PauseStore.State data=PauseStore.State.create(config,cp.elapsedSeconds,cp.roster,cp.eliminated,cp.scores,captures,stats);
            PauseStore store=new PauseStore(checkpoint);PauseStore.Receipt provisional=new PauseStore.Receipt(id,generation,PENDING);
            need(store.save(provisional,data).created,"checkpoint not newly written");
            PauseStore.State read=store.load(config,provisional);
            need(read.elapsedSeconds==cp.elapsedSeconds&&read.statsJson.equals(stats),"checkpoint readback mismatch");
            Bukkit.savePlayers();
            for(World world:Bukkit.getWorlds())world.save();
            Bukkit.getScheduler().runTaskLater(plugin,()->{
                if(!"PAUSED".equals(game.stateName())||game.elapsedSeconds()!=cp.elapsedSeconds){
                    plugin.getLogger().severe("FK_CHECKPOINT_INVALID frozen clock mismatch");return;
                }
                ack="FK_CHECKPOINT_PAUSED id="+id+" generation="+generation+" elapsed="+cp.elapsedSeconds;
                plugin.getLogger().info(ack);
            },45L);
        }catch(IOException|RuntimeException e){plugin.getLogger().severe("FK_CHECKPOINT_INVALID "+e.getClass().getSimpleName());}
        return true;
    }
    private void reject(){plugin.getLogger().warning("FK_CHECKPOINT_REJECTED");}
}
