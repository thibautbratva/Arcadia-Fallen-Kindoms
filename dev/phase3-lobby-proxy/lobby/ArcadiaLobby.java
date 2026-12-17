package shop.arcadialife.fk.edge;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import static net.kyori.adventure.text.format.NamedTextColor.*;
import org.bukkit.*;
import org.bukkit.command.*;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.inventory.*;
import org.bukkit.event.player.*;
import org.bukkit.inventory.*;
import org.bukkit.plugin.java.JavaPlugin;

/** Lobby-only, injected credentials, no slot access or operator privileges. */
public final class ArcadiaLobby extends JavaPlugin implements Listener {
    private static final long FRESH=15_000_000_000L;
    private static final class Session {
        Directory.Card card;
        Directory.Link pin;
        String linkKey=UUID.randomUUID().toString();
        long updated,nextPoll,nextLink;
        boolean busy,issuing,requested,unavailable;
        GameMode before;
        boolean fresh(){return card!=null&&System.nanoTime()-updated<FRESH&&!unavailable;}
    }
    private static final class Menu implements InventoryHolder {
        final UUID viewer;
        final Inventory inventory;
        Menu(UUID viewer) {
            this.viewer=viewer;
            inventory=Bukkit.createInventory(this,27,Component.text("Arcadia  /  Fallen Kingdoms",DARK_GRAY));
        }
        public Inventory getInventory(){return inventory;}
    }
    private LocalWire client;
    private final Map<UUID,Session> sessions=new HashMap<>();
    private boolean active;
    public void onEnable(){
        if(!Directory.endpoint("lobby",getServer().getIp(),getServer().getPort())
                ||!getServer().getPluginManager().isPluginEnabled("ArcadiaGuard")
                ||(client=LocalWire.configured(LocalWire.Scope.LOBBY))==null) {
            getLogger().warning("Lobby disabled: requires guarded loopback lobby and explicit local API configuration.");
            getServer().getPluginManager().disablePlugin(this);return;
        }
        active=true;
        getServer().getPluginManager().registerEvents(this,this);
        for(Player p:Bukkit.getOnlinePlayers())attach(p);
        getServer().getScheduler().runTaskTimer(this,()->{
            for(Player p:Bukkit.getOnlinePlayers()){
                Session s=sessions.get(p.getUniqueId());
                if(s!=null)poll(p,s);
            }
        },20L,20L);
    }
    private void attach(Player p) {
        UUID id=p.getUniqueId();
        if(sessions.containsKey(id))return;
        Session s=new Session();s.before=p.getGameMode();sessions.put(id,s);
        if(!p.isOp())p.setGameMode(GameMode.ADVENTURE);
        p.sendMessage(Component.text("ARCADIA  ",GOLD).append(Component.text("Fallen Kingdoms",WHITE)));
        p.sendMessage(Component.text("Ouvrir mon menu  /arcadia",YELLOW).clickEvent(ClickEvent.runCommand("/arcadia")));
        poll(p,s);
    }
    private void detach(Player p) {
        Session s=sessions.remove(p.getUniqueId());
        if(s!=null&&!p.isOp()&&p.getGameMode()==GameMode.ADVENTURE)p.setGameMode(s.before);
        if(menu(p)!=null)p.closeInventory();
    }
    @EventHandler public void join(PlayerJoinEvent e){attach(e.getPlayer());}
    @EventHandler public void quit(PlayerQuitEvent e){detach(e.getPlayer());}
    private void sync(UUID id,Session session,java.util.function.Consumer<Player> fn){
        if(!isEnabled())return;
        try{
            getServer().getScheduler().runTask(this,()->{
                Player p=Bukkit.getPlayer(id);
                if(active&&p!=null&&p.isOnline()&&sessions.get(id)==session)fn.accept(p);
            });
        }catch(org.bukkit.plugin.IllegalPluginAccessException ignored){} // callback races shutdown
    }
    private static long retry(Throwable x,long fallback){
        if(x instanceof CompletionException)x=x.getCause();
        return x instanceof LocalWire.Limit l?Math.max(fallback,l.seconds):fallback;
    }
    private void poll(Player p,Session s){
        long now=Instant.now().getEpochSecond();
        if(s.busy||now<s.nextPoll)return;
        s.busy=true;
        UUID id=p.getUniqueId();
        client.card(id).whenComplete((card,error)->sync(id,s,target->{
            s.busy=false;s.nextPoll=Instant.now().getEpochSecond()+retry(error,8);
            if(error!=null){
                if(!s.unavailable)target.sendMessage(Component.text("Statut indisponible. Nouvel essai automatique.",GRAY));
                s.unavailable=true;s.card=null;repaint(target,s);return;
            }
            boolean changed=!card.equals(s.card);
            s.updated=System.nanoTime();s.card=card;s.unavailable=false;
            if(card.linked()){s.pin=null;s.requested=false;}
            if(changed){
                target.sendMessage(Component.text(card.label(),GOLD).append(Component.text(
                    card.version()==null?"":"  /  Minecraft "+card.version(),WHITE)));
                if(card.action()!=null)invite(target,card);
                repaint(target,s);
            }
            if(!card.linked()&&!s.requested)link(target,s);
        }));
    }
    private static void invite(Player p,Directory.Card card){
        p.sendMessage(Component.text("Rejoindre ma partie  >  "+card.gameCode(),GREEN)
            .clickEvent(ClickEvent.runCommand(card.action())));
    }
    private static void display(Player p,Directory.Link l){
        p.sendMessage(Component.text("Sur Discord : /fk lier ",YELLOW).append(Component.text(l.code(),WHITE)));
        p.sendMessage(Component.text("Code personnel a usage unique. Ne le partage pas.",GRAY));
    }
    private void link(Player p,Session s){
        if(!s.fresh()||s.card.linked()||s.issuing)return;
        long now=Instant.now().getEpochSecond();
        if(s.pin!=null&&s.pin.expiry()>now){display(p,s.pin);return;}
        if(now<s.nextLink){p.sendMessage(Component.text("Nouvel essai dans "+(s.nextLink-now)+" s.",GRAY));return;}
        if(s.pin!=null){s.pin=null;s.linkKey=UUID.randomUUID().toString();}
        s.issuing=true;s.requested=true;
        UUID id=p.getUniqueId();
        client.link(id,s.linkKey).whenComplete((result,error)->sync(id,s,target->{
            s.issuing=false;s.nextLink=Instant.now().getEpochSecond()+retry(error,15);
            if(!s.fresh()||s.card.linked())return;
            if(error!=null){
                target.sendMessage(Component.text("Liaison indisponible. Reessaie via /arcadia.",GRAY));return;
            }
            s.pin=result;display(target,result);
        }));
    }
    private static Menu menu(Player p){
        return p.getOpenInventory().getTopInventory().getHolder() instanceof Menu m&&m.viewer.equals(p.getUniqueId())?m:null;
    }
    private static ItemStack tile(Material type,String name,String hint) {
        var item=new ItemStack(type);var meta=item.getItemMeta();
        meta.displayName(Component.text(name,GOLD));meta.lore(List.of(Component.text(hint,GRAY)));item.setItemMeta(meta);
        return item;
    }
    private static void fill(Menu m,Session s){
        Inventory i=m.inventory;
        if(!s.fresh()){
            i.clear();i.setItem(13,tile(Material.CLOCK,"Actualisation","Patiente un instant"));return;
        }
        var c=s.card;
        i.setItem(10,tile(Material.BOOK,"Ma partie",c.gameCode()==null?c.label():c.gameCode()+" / "+c.version()));
        i.setItem(12,tile(Material.CLOCK,"File d'attente",c.label()));
        i.setItem(14,tile(Material.NAME_TAG,"Equipe",c.team()==null?"Non attribuee":c.team()));
        i.setItem(16,tile(c.action()==null?Material.PAPER:Material.EMERALD,
                c.linked()?(c.action()==null?"Mon compte":"Rejoindre ma partie"):"Lier mon compte",
                c.linked()?(c.action()==null?"Compte lie":"Afficher l'invitation"):"Afficher le code en prive"));
    }
    private static void repaint(Player p,Session s){Menu m=menu(p);if(m!=null)fill(m,s);}
    public boolean onCommand(CommandSender sender,Command cmd,String name,String[] args){
        if(!(sender instanceof Player p))return true;
        Session s=sessions.get(p.getUniqueId());if(s==null)return true;
        Menu m=new Menu(p.getUniqueId());fill(m,s);p.openInventory(m.inventory);
        poll(p,s);return true;
    }
    @EventHandler public void drag(InventoryDragEvent e){
        if(e.getView().getTopInventory().getHolder() instanceof Menu)e.setCancelled(true);
    }
    @EventHandler public void pick(InventoryClickEvent e){
        if(!(e.getView().getTopInventory().getHolder() instanceof Menu m))return;
        e.setCancelled(true);
        if(!(e.getWhoClicked() instanceof Player p)||!m.viewer.equals(p.getUniqueId()))return;
        var s=sessions.get(m.viewer);int n=e.getRawSlot();
        if(s==null||!(n==10||n==12||n==14||n==16))return;
        sync(m.viewer,s,target->{
            if(menu(target)!=m)return;
            if(!s.fresh()){fill(m,s);poll(target,s);return;}
            var c=s.card;
            if(n==16){
                target.closeInventory();
                if(!c.linked())link(target,s);
                else if(c.action()!=null)invite(target,c);
                else target.sendMessage(Component.text("Compte lie.",GREEN));
            }else{
                target.sendMessage(Component.text(n==14?"Equipe : "+(c.team()==null?"aucune":c.team()):
                    n==10&&c.version()!=null?c.gameCode()+" / Minecraft "+c.version():c.label(),GOLD));
            }
        });
    }
    public void onDisable(){
        active=false;
        if(client!=null)client.close();
        for(Player p:Bukkit.getOnlinePlayers())if(sessions.containsKey(p.getUniqueId()))detach(p);
        sessions.clear();
    }
}
