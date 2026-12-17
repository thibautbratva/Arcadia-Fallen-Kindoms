package shop.arcadialife.fk.platform;
import java.nio.file.*;
import java.util.*;
import java.io.IOException;
import shop.arcadialife.fk.core.binding.*;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.pause.PauseStore;
import shop.arcadialife.fk.core.rules.Match;
import shop.arcadialife.fk.common.Json;
import shop.arcadialife.fk.platform.GameBinding.*;

final class NativeCheckpoint {
  static void must(boolean ok,String label){if(!ok)throw new IllegalStateException(label);}
  static GameBinding open(SlotPlugin plugin,GameBinding.Factory provider,Path config) throws IOException {
    must("127.0.0.1".equals(plugin.getServer().getIp())&&plugin.getServer().getPort()==35874,"isolated listener");
    must(org.bukkit.Bukkit.isPrimaryThread(),"main server thread");
    String mode=System.getProperty("arcadia.checkpoint.fixture","");
    must(mode.equals("first")||mode.equals("second"),"isolated fixture only");
    GameConfig g=GameConfig.read(config);
    must(g.paid&&"26.3".equals(g.version)&&"FK7KQ2".equals(g.gameCode)&&
         g.host.equals(UUID.fromString("a7d4f78c-27c6-3a05-9f71-96f6710d2461")),"synthetic session");
    FkFactory factory=(FkFactory)provider;
    Path local=config.getParent().resolve("checkpoint");
    PauseStore store=new PauseStore(local);
    String placeholder="a".repeat(64);
    String digest=mode.equals("first")?placeholder:System.getProperty("arcadia.checkpoint.worldSha256","");
    must(digest.matches("[a-f0-9]{64}")&&(mode.equals("first")||!digest.equals(placeholder)),"physical world digest");
    UUID checkpoint=UUID.fromString("de212aeb-b342-45ba-a40b-8b5a56fc9757");
    PauseStore.Receipt receipt=new PauseStore.Receipt(checkpoint,5,digest);
    UUID blue=g.teams.get("blue").members.iterator().next();
    Point redBase=new Point("world","NORMAL",-150,72,40),blueBase=new Point("world","NORMAL",150,69,40);
    if(mode.equals("first")){
      FkBinding fk=(FkBinding)factory.open(config,false);
      must(fk.command(g.host,Command.START,null,null),"start");
      fk.position(g.host,redBase); fk.position(blue,blueBase);
      for(int i=0;i<g.daySeconds*3;i++)fk.tick();
      fk.onDeath(blue,g.host);
      must(fk.command(g.host,Command.PAUSE,null,null),"pause");
      Match.Checkpoint cp=fk.checkpoint();
      must(cp.elapsedSeconds==3600&&cp.scores.get("red")==1&&cp.captures.isEmpty(),"source state");
      String stats=fk.snapshot(4);
      must(counter(stats,g.host,"kills")==1&&counter(stats,blue,"deaths")==1,"source stats");
      must(store.save(receipt,PauseStore.State.create(g,cp.elapsedSeconds,cp.roster,cp.eliminated,cp.scores,
           Collections.<PauseStore.Capture>emptyList(),stats)).created,"first write");
      plugin.getLogger().info("FK_NATIVE_PAUSE_OK time=3600 red=1 kills=1 deaths=1 seq=4 generation=5");
      return fk;
    }
    boolean wrong=false;
    try{store.load(g,new PauseStore.Receipt(checkpoint,5,(digest.charAt(0)=='0'?'1':'0')+digest.substring(1)));}catch(IllegalArgumentException|IOException e){wrong=true;}
    must(wrong,"incorrect manifest accepted");
    PauseStore.State v=store.load(g,receipt);
    must(v.captures.isEmpty()&&v.statsSequence==4,"checkpoint fixture shape");
    Match.Checkpoint cp=new Match.Checkpoint(Match.State.PAUSED,v.elapsedSeconds,v.roster,v.eliminated,v.scores,Collections.<Match.Capture>emptyList());
    boolean consumed=false;try{factory.bindPaused(g,false,cp,v.statsJson,5,5,6);}catch(IllegalArgumentException e){consumed=true;}
    must(consumed,"consumed generation admitted");
    FkBinding fk=factory.bindPaused(g,false,cp,v.statsJson,5,4,6);
    fk.tick();
    must("PAUSED".equals(fk.stateName())&&fk.elapsedSeconds()==3600&&fk.teamScore("red")==1,"restored paused state");
    boolean old=false;try{fk.snapshot(6);}catch(IllegalArgumentException|IllegalStateException e){old=true;}
    must(old,"old sequence accepted");
    must(fk.command(g.host,Command.RESUME,null,null),"resume");
    fk.position(g.host,redBase);fk.tick();
    must(fk.elapsedSeconds()==3601&&fk.teamScore("red")==1,"first resumed tick");
    String next=fk.snapshot(7);
    must(((Number)((Map<?,?>)Json.parse(next)).get("sequence")).intValue()==7&&
         counter(next,g.host,"kills")==1&&counter(next,blue,"deaths")==1,"restored stats");
    must(fk.command(g.host,Command.PAUSE,null,null),"pause restored fixture before admission");
    plugin.getLogger().info("FK_NATIVE_RESTORE_OK time=3600->3601 red=1 kills=1 deaths=1 seq=4->7 replay_refused=true");
    return fk;
  }
  static int counter(String doc,UUID player,String field) {
    for(Object row:(List<?>)((Map<?,?>)Json.parse(doc)).get("players")){
      Map<?,?> stats=(Map<?,?>)row;
      if(player.toString().equals(stats.get("uuid")))return ((Number)stats.get(field)).intValue();
    }
    throw new IllegalStateException("unknown player");
  }
}