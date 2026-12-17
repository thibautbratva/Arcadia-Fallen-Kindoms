package shop.arcadialife.fk.platform;
import java.util.*;
import org.bukkit.ChatColor;
import org.bukkit.entity.Player;
import org.bukkit.scoreboard.*;

/** Team UI in a disposable FK slot. No interception of global chat. All operations on Bukkit main thread. */
@SuppressWarnings("deprecation")
final class TeamLines {
    private final GameBinding game;
    private final Scoreboard board;
    private final Map<String,Team> teams=new LinkedHashMap<>();
    private final Map<UUID,String> original=new HashMap<>(),applied=new HashMap<>();
    TeamLines(GameBinding game,Scoreboard board) {
        this.game=game;this.board=board;
        for(String id:game.teamIds()) {
            Team t=board.registerNewTeam("fkteam"+teams.size());
            t.setPrefix(color(game,id)+"["+Sidebar.trim(game.teamName(id),10)+"] ");
            teams.put(id,t);
        }
    }
    static String color(GameBinding game,String id) {
        try {
            ChatColor c=ChatColor.valueOf(String.valueOf(game.teamColor(id)).toUpperCase(Locale.ROOT));
            if(c.isColor())return c.toString();
        } catch(IllegalArgumentException ignored) {}
        return "\u00a7f";
    }
    static String list(String shade,String team,String username) {
        String compact=shade+"["+Sidebar.trim(team,1)+"]"+username;
        if(compact.length()<=16)return compact;
        return shade.length()+username.length()<=16?shade+username:username;
    }
    void update(Player p) {
        UUID id=p.getUniqueId();
        String key=game.teamId(id);
        Team desired=teams.get(key);
        if(desired==null){restore(p);return;}
        if(!desired.hasEntry(p.getName()))desired.addEntry(p.getName());
        String display=list(color(game,key),game.teamName(key),p.getName());
        if(!display.equals(applied.get(id))) {
            original.putIfAbsent(id,p.getPlayerListName());
            p.setPlayerListName(display);applied.put(id,display);
        }
    }
    void restore(Player p) {
        UUID id=p.getUniqueId();
        Team old=board.getEntryTeam(p.getName());
        if(old!=null&&teams.containsValue(old))old.removeEntry(p.getName());
        String saved=original.remove(id),ours=applied.remove(id);
        if(saved!=null&&Objects.equals(ours,p.getPlayerListName()))p.setPlayerListName(saved.equals(p.getName())?null:saved);
    }
    static String body(String[] args) {
        if(args.length<2)return null;
        String s=String.join(" ",Arrays.copyOfRange(args,1,args.length));
        if(s.length()>160||s.trim().isEmpty())return null;
        for(int i=0;i<s.length();i++)if(s.charAt(i)=='\u00a7'||Character.isISOControl(s.charAt(i)))return null;
        return s.trim();
    }
    static boolean receive(String source,String target,boolean sourceSpec,boolean targetSpec) {
        return source!=null&&!sourceSpec&&!targetSpec&&source.equals(target);
    }
    void send(Player sender,String[] args) {
        UUID source=sender.getUniqueId();
        String id=game.teamId(source),message=body(args);
        if(message==null||!teams.containsKey(id)||game.isSpectator(source)) {
            sender.sendMessage("ArcadiaFK : canal indisponible ou message incorrect (/fk team <texte>).");return;
        }
        String text=color(game,id)+"["+Sidebar.trim(game.teamName(id),10)+"] "+sender.getName()+"\u00a7f : "+message;
        List<Player> recipients=new ArrayList<>();
        for(Player target:sender.getServer().getOnlinePlayers()) {
            UUID to=target.getUniqueId();
            if(receive(id,game.teamId(to),false,game.isSpectator(to)))recipients.add(target);
        }
        for(Player target:recipients)target.sendMessage(text);
    }
}
