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
    must("127.0.0.1".equals(plugin.getServer().getIp())&&plugin.getServer().getPort()==35883,"isolated listener");
    must(org.bukkit.Bukkit.isPrimaryThread(),"main server thread");
    String mode=System.getProperty("arcadia.checkpoint.fixture","");
    must(mode.equals("second"),"isolated cold restore only");
    GameConfig g=GameConfig.read(config);
    must(g.paid&&"26.3".equals(g.version)&&"FK7KQ2".equals(g.gameCode)&&
         g.host.equals(UUID.fromString("a7d4f78c-27c6-3a05-9f71-96f6710d2461")),"synthetic session");
    FkFactory factory=(FkFactory)provider;
    Path local=config.getParent().resolve("checkpoint");
    String nonce=System.getProperty("arcadia.generationNonce",""), marker=System.getProperty("arcadia.restore.markerSha256","");
    long target=Long.parseLong(System.getProperty("arcadia.restore.targetGeneration","0")), floor=Long.parseLong(System.getProperty("arcadia.restore.consumedGeneration","-1"));
    RestoreMarker.Verified opened=RestoreMarker.open(local,g,marker,nonce,target,floor);
    long source=opened.receipt().generation;
    plugin.getLogger().info("FK_RESTORE_LEASE source="+source+" target="+target+" sequenceFloor=6");
    String wrongHash=(marker.charAt(0)=='0'?'1':'0')+marker.substring(1), wrongNonce=(nonce.charAt(0)=='0'?'1':'0')+nonce.substring(1);
    reject(()->RestoreMarker.open(local,g,wrongHash,nonce,target,floor),"unverified restore marker hash");
    reject(()->RestoreMarker.open(local,g,marker,wrongNonce,target,floor),"wrong target lease");
    reject(()->RestoreMarker.open(local,g,marker,nonce,source,floor),"wrong target lease");
    reject(()->RestoreMarker.open(local,g,marker,nonce,target,source),"stale or replayed source generation");
    plugin.getLogger().info("FK_RESTORE_MARKER_NEGATIVES_OK unverified_hash wrong_nonce target_replay consumed_replay");
    PauseStore.State v=opened.state();
    UUID blue=g.teams.get("blue").members.iterator().next(); Point redBase=new Point("world","NORMAL",-150,72,40);
    must(v.captures.isEmpty()&&v.statsSequence==4,"checkpoint fixture shape");
    int elapsed=v.elapsedSeconds; Match.Checkpoint cp=new Match.Checkpoint(Match.State.PAUSED,v.elapsedSeconds,v.roster,v.eliminated,v.scores,Collections.<Match.Capture>emptyList());
    boolean consumed=false;try{factory.bindPaused(g,false,cp,v.statsJson,source,source,6);}catch(IllegalArgumentException e){consumed=true;}
    must(consumed,"consumed generation admitted");
    FkBinding fk=factory.bindPaused(g,false,cp,v.statsJson,source,floor,6);
    fk.tick();
    must("PAUSED".equals(fk.stateName())&&fk.elapsedSeconds()==elapsed&&fk.teamScore("red")==1,"restored paused state");
    boolean old=false;try{fk.snapshot(6);}catch(IllegalArgumentException|IllegalStateException e){old=true;}
    must(old,"old sequence accepted");
    must(fk.command(g.host,Command.RESUME,null,null),"resume");
    fk.position(g.host,redBase);fk.tick();
    must(fk.elapsedSeconds()==elapsed+1&&fk.teamScore("red")==1,"first resumed tick");
    String next=fk.snapshot(7);
    must(((Number)((Map<?,?>)Json.parse(next)).get("sequence")).intValue()==7&&
         counter(next,g.host,"kills")==1&&counter(next,blue,"deaths")==1,"restored stats");
    must(fk.command(g.host,Command.PAUSE,null,null),"pause restored fixture before admission");
    plugin.getLogger().info("FK_NATIVE_RESTORE_OK time="+elapsed+"->"+(elapsed+1)+" red=1 kills=1 deaths=1 seq=4->7 replay_refused=true");
    return fk;
  }
  interface Check {void run() throws IOException;}
  static void reject(Check check,String expected)throws IOException {
    try{check.run();}catch(IllegalArgumentException ex){must(expected.equals(ex.getMessage()),"wrong rejection: "+ex.getMessage());return;}
    throw new IllegalStateException("mismatch was admitted");
  }
  static int counter(String doc,UUID player,String field) {
    for(Object row:(List<?>)((Map<?,?>)Json.parse(doc)).get("players")){
      Map<?,?> stats=(Map<?,?>)row;
      if(player.toString().equals(stats.get("uuid")))return ((Number)stats.get(field)).intValue();
    }
    throw new IllegalStateException("unknown player");
  }
}