import java.nio.file.*;
import java.util.*;
import java.nio.charset.StandardCharsets;
import shop.arcadialife.fk.common.Json;
import shop.arcadialife.fk.core.binding.*;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.pause.PauseStore;
import shop.arcadialife.fk.core.rules.Match;
import shop.arcadialife.fk.platform.GameBinding;
import shop.arcadialife.fk.platform.GameBinding.*;

public final class GameCheckpointProof {
  static int checks=0;
  static void check(boolean b,String label){if(!b)throw new AssertionError(label);checks++;}
  interface Attempt{void check() throws Exception;}
  static void denied(Attempt a,String label) throws Exception {
    try{a.check();}catch(IllegalStateException|IllegalArgumentException|java.io.IOException e){checks++;return;}
    throw new AssertionError(label);
  }
  static Match.Checkpoint unpack(PauseStore.State v){
    List<Match.Capture> captures=new ArrayList<>();
    for(PauseStore.Capture c:v.captures) captures.add(new Match.Capture(c.player,c.attacker,c.target,c.second));
    return new Match.Checkpoint(Match.State.PAUSED,v.elapsedSeconds,v.roster,v.eliminated,v.scores,captures);
  }
  static Map<?,?> stats(String json,UUID player){
    Map<?,?> root=(Map<?,?>)Json.parse(json);
    for(Object row:(List<?>)root.get("players")){
       Map<?,?> entry=(Map<?,?>)row;
       if(player.toString().equals(entry.get("uuid")))return entry;
    }
    throw new AssertionError("player absent from snapshot");
  }
  public static void main(String[] args) throws Exception {
    boolean legacy=args[2].equals("legacy");
    String input=new String(Files.readAllBytes(Paths.get(args[0])),StandardCharsets.UTF_8)
      .replace("\"paid\": false","\"paid\": true");
    if(!legacy)input=input.replace("1.8.9","26.3");
    GameConfig g=GameConfig.parse(input); UUID h=g.host,b=g.teams.get("blue").members.iterator().next();
    GameBinding.Factory declared=ServiceLoader.load(GameBinding.Factory.class).iterator().next();
    check(declared instanceof FkFactory,"packaged provider");
    FkFactory factory=(FkFactory)declared;
    PauseStore store=new PauseStore(Paths.get(args[1]));
    UUID id=UUID.fromString("de212aeb-b342-45ba-a40b-8b5a56fc9757");
    String hash=String.join("",Collections.nCopies(64,"a"));
    PauseStore.Receipt receipt=new PauseStore.Receipt(id,5,hash);
    String frozen;
    int seconds;
    try(FkBinding fk=factory.bind(g,legacy)){
      check(fk.command(h,Command.START,null,null),"start");
      fk.position(h,new Point("world","NORMAL",-150,72,40));
      fk.position(b,new Point("world","NORMAL",150,69,40));
      for(int i=0;i<g.daySeconds*3;i++)fk.tick();
      fk.onDeath(b,h);
      check(fk.command(h,Command.PAUSE,null,null),"pause");
      Match.Checkpoint cp=fk.checkpoint(); seconds=cp.elapsedSeconds;
      frozen=fk.snapshot(4);
      check(seconds>0 && cp.scores.get("red")==1,"nonzero elapsed and score");
      check(stats(frozen,h).get("kills").equals(1L),"pre-save kill");
      check(store.save(receipt,PauseStore.State.create(g,seconds,cp.roster,cp.eliminated,cp.scores,
            Collections.<PauseStore.Capture>emptyList(),frozen)).created,"created durable-format checkpoint");
    }
    PauseStore.State v=store.load(g,receipt);
    check(v.statsJson.equals(frozen)&&v.statsSequence==4,"original exact stats snapshot");
    denied(()->store.load(g,new PauseStore.Receipt(id,5,hash.replace('a','b'))),"foreign world hash read");
    denied(()->factory.bindPaused(g,legacy,unpack(v),v.statsJson,5,5,6),"consumed generation was reused");
    try(FkBinding restored=factory.bindPaused(g,legacy,unpack(v),v.statsJson,5,4,6)){
      restored.tick();
      check("PAUSED".equals(restored.stateName())&&restored.elapsedSeconds()==seconds&&restored.teamScore("red")==1,"stable paused state");
      denied(()->restored.snapshot(6),"durable sequence floor reused");
      check(restored.command(h,Command.RESUME,null,null),"resume");
      restored.position(h,new Point("world","NORMAL",-150,72,40));
      restored.tick();
      check(restored.elapsedSeconds()==seconds+1&&restored.teamScore("red")==1,"first resumed tick");
      String next=restored.snapshot(7);
      check(((Map<?,?>)Json.parse(next)).get("sequence").equals(7L),"next sequence");
      check(stats(next,h).get("kills").equals(1L)&&stats(next,b).get("deaths").equals(1L),"restored player stats");
    }
    System.out.println("PASS "+checks+" offline checkpoint checks "+args[2]+" on Java "+System.getProperty("java.version")+", elapsed="+seconds+", red score=1, stats sequence 4 -> 7");
  }
}