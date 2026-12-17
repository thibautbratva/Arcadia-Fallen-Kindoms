package shop.arcadialife.fk.platform;
import org.bukkit.entity.Player;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.config.LocalGameApi;
import shop.arcadialife.fk.core.config.LocalGameApi.Event;
import shop.arcadialife.fk.core.binding.FkBinding;
import java.util.concurrent.*;
import java.util.UUID;

/** Disposable, one generation; no resume, no retries. Receipts gate the runner, not production. */
final class MatchEvents implements AutoCloseable {
    private final SlotPlugin plugin;
    private final LocalGameApi api;
    private final ExecutorService sender;
    private final UUID host;
    private volatile boolean failed;
    private boolean started, finished;
    MatchEvents(SlotPlugin plugin,GameConfig config){
        if(!"127.0.0.1".equals(plugin.getServer().getIp()) || plugin.getServer().getPort()!=35863 ||
            !plugin.getServer().getPluginManager().isPluginEnabled("ArcadiaGuard") ||
            !"FKCONTROL17".equals(config.gameCode) || config.paid || !config.mode17 ||
            !"1.7.10".equals(config.version) || config.maxSeconds!=15 || !Boolean.getBoolean("arcadia.fixture") ||
            !UUID.fromString("0776e368-b007-3ab1-888b-98f96cb43697").equals(config.host))
            throw new IllegalStateException("Profile mismatch");
        this.plugin=plugin;this.host=config.host;api=new LocalGameApi(config);
        sender=Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"FK-ephemeral-events");t.setDaemon(true);return t;});
        enqueue(Event.READY,1,null);
    }
    void accepted(Player p,String[] args,GameBinding game){
        if(args.length!=1||!"start".equalsIgnoreCase(args[0])||started)return;
        if(!host.equals(p.getUniqueId())||!"RUNNING".equals(game.stateName()))throw new IllegalStateException("invalid start");
        started=true;plugin.getLogger().info("FK_ATTESTED_HOST "+p.getUniqueId()+" START");
        enqueue(Event.STARTED,2,null);
    }
    void observe(GameBinding game){
        if(finished||!started||!"FINISHED".equals(game.stateName()))return;
        finished=true;
        // Snapshot synchronously on the Bukkit thread; background I/O never reads mutable state.
        String doc=((FkBinding)game).snapshot(3L);
        if(doc==null){failed=true;plugin.getLogger().severe("FK_MISSING_STATS");return;}
        enqueue(Event.STATS,3,doc);enqueue(Event.ENDED,4,null);
    }
    private void enqueue(Event e,int sequence,String doc){
        sender.execute(()->{
            if(failed)return;
            try{
                api.send(e,doc==null?"{\"gameCode\":\"FKCONTROL17\",\"sequence\":"+sequence+"}":doc);
                plugin.getLogger().info("FK_HTTP_ACK "+e.name()+" "+sequence);
                if(e==Event.ENDED)plugin.getServer().getScheduler().runTaskLater(plugin,(Runnable)()->{
                    for(Player p:new java.util.ArrayList<Player>(plugin.getServer().getOnlinePlayers()))
                        p.kickPlayer("Retour au lobby Arcadia.");
                },60L);
            }catch(Exception x){
                failed=true;
                String why=x.getMessage();
                plugin.getLogger().severe("FK_HTTP_FAILED "+e.name()+" "+x.getClass().getSimpleName()+
                     (why!=null&&why.matches("Local event rejected: HTTP [0-9]{3}")?" "+why:""));
            }
        });
    }
    public void close(){sender.shutdownNow();}
}
