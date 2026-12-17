package shop.arcadialife.fk.qa;
import java.nio.file.*;
import java.util.*;
import com.google.inject.Inject;
import com.velocitypowered.api.event.Subscribe;
import com.velocitypowered.api.event.ResultedEvent.ComponentResult;
import com.velocitypowered.api.event.connection.LoginEvent;
import com.velocitypowered.api.proxy.ProxyServer;
import net.kyori.adventure.text.Component;
import org.slf4j.Logger;
public final class LisiereRoster {
 private final ProxyServer server;
 private final Set<UUID> roster;
 @Inject public LisiereRoster(ProxyServer server, Logger log){
  this.server=server;Set<UUID> valid=Set.of();
  try{
   Path f=Path.of("lisiere-allowlist.txt");
   if(Files.size(f)>1024)throw new IllegalArgumentException();
   valid=parse(Files.readAllLines(f));
  }catch(Exception e){log.error("Allowlist absente ou invalide : tous les acces sont refuses.");}
  roster=valid;
 }
 static Set<UUID> parse(List<String> rows){
  if(rows.size()<3||rows.size()>8)throw new IllegalArgumentException();
  Set<UUID> set=new HashSet<>();
  for(String u:rows)if(!u.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")||!set.add(UUID.fromString(u)))throw new IllegalArgumentException();
  return Set.copyOf(set);
 }
 static boolean allowed(Set<UUID> s,boolean onlineMode,boolean officialSession,UUID id,int protocol){return onlineMode&&officialSession&&protocol==47&&s.contains(id);}
 @Subscribe public void login(LoginEvent e){
  var p=e.getPlayer();
  if(!allowed(roster,server.getConfiguration().isOnlineMode(),p.isOnlineMode(),p.getUniqueId(),p.getProtocolVersion().getProtocol()))
    e.setResult(ComponentResult.denied(Component.text("Lisiere : roster prive, Minecraft Java officiel 1.8.9 uniquement.")));
 }
 public static void main(String[] args){
  var a="00000000-0000-4000-8000-000000000001";
  var b="00000000-0000-4000-8000-000000000002";
  var c="00000000-0000-4000-8000-000000000003";
  var set=parse(List.of(a,b,c));var aa=UUID.fromString(a);
  if(!allowed(set,true,true,aa,47)||allowed(set,false,true,aa,47)||allowed(set,true,false,aa,47)||allowed(set,true,true,aa,5)||allowed(set,true,true,UUID.randomUUID(),47))throw new AssertionError();
  for(var bad:List.of(List.of(a,b),List.of(a,b,b),List.of(a,b,"invalid"))){try{parse(bad);throw new AssertionError();}catch(IllegalArgumentException expected){}}
  System.out.println("PASS roster preflight: exact protocol, official sessions, cardinality, duplicate, non-member");
 }
}
