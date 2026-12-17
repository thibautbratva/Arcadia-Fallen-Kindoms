package shop.arcadialife.fk.platform;
import java.util.*;
import org.bukkit.ChatColor;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.player.*;
import org.bukkit.scoreboard.*;

/** Stable sidebar. No titles; caps both objective id and score-team prefix to legacy widths. */
@SuppressWarnings("deprecation")
final class Sidebar implements Listener {
    private final GameBinding game;
    private final Scoreboard board;
    final TeamLines teams;
    private final Map<UUID,Scoreboard> previous=new HashMap<>();
    private final List<Team> rows=new ArrayList<>();
    Sidebar(GameBinding game,ScoreboardManager manager) {
        this.game=game;
        board=manager.getNewScoreboard();
        teams=new TeamLines(game,board);
        Objective title=board.registerNewObjective("fk_live","dummy");
        title.setDisplayName("\u00a76\u00a7lARCADIA \u00a7fFK");
        title.setDisplaySlot(DisplaySlot.SIDEBAR);
        int size=4+game.teamIds().size();
        if(size>15)throw new IllegalArgumentException("sidebar capacity");
        for(int i=0;i<size;i++) {
            Team t=board.registerNewTeam("fkrow"+i);
            String entry="\u00a7"+Integer.toHexString(i);
            t.addEntry(entry);
            title.getScore(entry).setScore(size-i);
            rows.add(t);
        }
        refresh();
    }
    static String time(int seconds) {
        int n=Math.max(0,seconds),minutes=n/60;
        return (minutes<10?"0":"")+minutes+":"+(n%60<10?"0":"")+(n%60);
    }
    static String trim(String s,int max) {
        String clean=s==null?"":s.replaceAll("\u00a7.?|[\\p{Cntrl}]","");
        int end=Math.min(clean.length(),max);
        if(end>0&&Character.isHighSurrogate(clean.charAt(end-1)))end--;
        return clean.substring(0,end);
    }
    static String label(String s) {
        switch(s) {
            case "PREPARATION": return "Preparation";
            case "PVP": return "PvP";
            case "NETHER": return "Nether";
            case "ASSAULT": return "Assaut";
            case "END": return "End";
            case "WAITING": return "En attente";
            case "PAUSED": return "En pause";
            case "FINISHED": return "Termine";
            default: return "En cours";
        }
    }
    private void set(int i,String s) {
        Team t=rows.get(i);
        if(s.length()>16) throw new IllegalArgumentException("sidebar width");
        if(!s.equals(t.getPrefix())) t.setPrefix(s);
    }
    void refresh() {
        set(0,"\u00a7eJour "+game.day());
        set(1,"\u00a7fReste "+time(game.remainingSeconds()));
        set(2,"\u00a7b"+label("RUNNING".equals(game.stateName())?game.phaseName():game.stateName()));
        set(3,"\u00a76Equipes");
        int i=4;
        for(String id:game.teamIds()) {
            String tag=id.equals(game.winnerTeam())?"WIN":game.teamActive(id)?"OK":"OUT";
            set(i++,TeamLines.color(game,id)+trim(game.teamName(id),10)+" "+tag);
        }
    }
    @EventHandler(priority=EventPriority.MONITOR)
    public void join(PlayerJoinEvent e) {
        Player p=e.getPlayer();
        previous.put(p.getUniqueId(),p.getScoreboard());
        teams.update(p);
        p.setScoreboard(board);
    }
    @EventHandler(priority=EventPriority.MONITOR)
    public void quit(PlayerQuitEvent e) { restore(e.getPlayer()); }
    void restore(Player p) {
        teams.restore(p);
        Scoreboard old=previous.remove(p.getUniqueId());
        if(old!=null&&p.getScoreboard()==board)p.setScoreboard(old);
    }
}
