package shop.arcadialife.fk.platform;
import java.nio.file.*;
import java.util.*;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

/** Disposable slot only. A partial build must never be treated as a ready slot. */
public final class SlotPlugin extends JavaPlugin {
    private GameBinding game; private LegacyResume legacyResume;
    private Bridge bridge;
    private Spectators spectators;
    private Sidebar sidebar;
    private String previous="";
    static boolean modernApi(String api) {
        return "26.3".equals(api) || api.startsWith("26.3-") || api.matches("26[.]3[.]build[.][0-9]+-[A-Za-z0-9._-]+");
    }
    private void publish() {
        String tag="FK_EVENT state="+game.stateName()+" day="+game.day()+" phase="+game.phaseName();
        if("FINISHED".equals(game.stateName()))
            tag+=" reason="+game.finishReason()+" winner="+game.winnerTeam();
        if(previous.equals(tag)) return;
        previous=tag;
        getLogger().info(tag);
        String msg="ArcadiaFK : Jour "+game.day()+" / "+game.phaseName()+" / "+game.stateName();
        if("FINISHED".equals(game.stateName())) msg="ArcadiaFK : Fin "+game.finishReason()+" / Vainqueur : "+(game.winnerTeam()==null?"aucun":game.winnerTeam());
        for(Player p:getServer().getOnlinePlayers()) p.sendMessage(msg);
    }

    @Override public void onEnable() {
        try {
            SlotPermission.require(Boolean.getBoolean("arcadia.slot.enable"), System.getProperty("arcadia.slot.port"), getServer().getIp(), getServer().getPort(), getServer().getOnlineMode(), getServer().getPluginManager().isPluginEnabled("ArcadiaGuard"));
            Path config=Paths.get("game.json").toAbsolutePath().normalize();
            if(!Files.isRegularFile(config,LinkOption.NOFOLLOW_LINKS)) throw new IllegalStateException("game.json");
            Iterator<GameBinding.Factory> it=ServiceLoader.load(GameBinding.Factory.class,getClass().getClassLoader()).iterator();
            if(!it.hasNext()) throw new IllegalStateException("missing binding");
            GameBinding.Factory factory=it.next();
            if(it.hasNext()) throw new IllegalStateException("multiple bindings");
            String api=getServer().getBukkitVersion();
            boolean legacy=api.startsWith("1.8.8-");
            if(!legacy) throw new IllegalStateException("unknown server");
            if(Boolean.getBoolean("arcadia.checkpoint.enable")) { legacyResume=LegacyResume.open(this,factory,config); game=legacyResume.binding(); } else { if(System.getProperty("arcadia.restore.markerSha256")!=null) throw new IllegalStateException("resume opt-in required"); game=Objects.requireNonNull(factory.open(config,legacy)); }
            bridge=new Bridge(game,()->getLogger().severe("FK_BINDING_FAULT: actions refused, stop this slot"));
            getServer().getPluginManager().registerEvents(new SlotListener(bridge),this);
            spectators=new Spectators(bridge);
            getServer().getPluginManager().registerEvents(spectators,this);
            sidebar=new Sidebar(game,getServer().getScoreboardManager());
            getServer().getPluginManager().registerEvents(sidebar,this);
            if(game.mode17()) {
                org.bukkit.event.Listener compat=(org.bukkit.event.Listener)Class.forName(
                    "shop.arcadialife.fk.compat17.Legacy17Listener",true,getClass().getClassLoader()).getDeclaredConstructor().newInstance();
                getServer().getPluginManager().registerEvents(compat,this);
                getLogger().info("FK_COMPAT17_READY");
            }
            getServer().getScheduler().runTaskTimer(this,(Runnable)()->{
                for(Player player:getServer().getOnlinePlayers()) {
                    if(player.isDead()) bridge.leave(player.getUniqueId());
                    else bridge.position(player.getUniqueId(),SlotListener.point(player.getLocation()));
                }
                bridge.tick();
                for(Player player:getServer().getOnlinePlayers()) {spectators.update(player);sidebar.teams.update(player);}
                sidebar.refresh();
                publish();
            },20L,20L);
            getLogger().info("FK_BINDING_READY");
        } catch(Exception | ServiceConfigurationError | LinkageError failure) {
            getLogger().severe("FK_NOT_READY: "+failure.getClass().getSimpleName()+"; refuse slot registration");
            getServer().getPluginManager().disablePlugin(this);
        }
    }
    @Override public boolean onCommand(CommandSender sender,Command command,String label,String[] args) {
        if("fkctl".equalsIgnoreCase(command.getName())) { if(legacyResume==null) {sender.sendMessage("ArcadiaFK : commande indisponible."); return true;} return legacyResume.control(sender,args); }
        if(legacyResume!=null && legacyResume.frozenForShutdown()) {sender.sendMessage("ArcadiaFK : commande refusee."); return true;}
        if(bridge==null || !(sender instanceof Player) || !"fk".equalsIgnoreCase(command.getName())) {
            sender.sendMessage("ArcadiaFK : commande indisponible."); return true;
        }
        if(args.length>0&&"team".equalsIgnoreCase(args[0])){
            sidebar.teams.send((Player)sender,args);return true;
        }
        boolean ok=bridge.command(((Player)sender).getUniqueId(),args,s->{
            Player target=getServer().getPlayerExact(s);
            return target==null?null:target.getUniqueId();
        });
        sender.sendMessage(ok?"ArcadiaFK : commande acceptee.":"ArcadiaFK : commande refusee ou invalide.");
        return true;
    }
    @Override public void onDisable() {
        if(sidebar!=null) {
            for(Player player:getServer().getOnlinePlayers())sidebar.restore(player);
            sidebar=null;
        }
        if(spectators!=null) {
            for(Player player:getServer().getOnlinePlayers())spectators.restore(player);
            spectators=null;
        }
        bridge=null;
        if(game!=null) {GameBinding last=game; game=null; last.close();}
    }
}
