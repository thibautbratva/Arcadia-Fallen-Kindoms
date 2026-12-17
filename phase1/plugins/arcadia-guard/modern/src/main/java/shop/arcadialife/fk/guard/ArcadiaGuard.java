package shop.arcadialife.fk.guard;

import org.bukkit.plugin.java.JavaPlugin;
import java.nio.file.*;

public final class ArcadiaGuard extends JavaPlugin {
    @Override public void onEnable() {
        String token=null;
        try {
            Path path=Path.of(System.getProperty("arcadia.forwarding.file",""));
            if(path.isAbsolute() && Files.isRegularFile(path) && Files.size(path)<=258) {
                String candidate=Files.readString(path).stripTrailing();
                if(candidate.matches("[!-~]{32,256}")) token=candidate;
            }
        } catch (java.io.IOException | InvalidPathException ignored) {}
        getServer().getPluginManager().registerEvents(new GuardListener(token),this);
        if(token==null) getLogger().severe("Cle proxy absente ou invalide : toutes les connexions sont refusees.");
    }
}
