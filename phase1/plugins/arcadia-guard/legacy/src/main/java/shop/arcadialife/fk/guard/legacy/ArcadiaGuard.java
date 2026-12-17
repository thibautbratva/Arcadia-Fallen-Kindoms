package shop.arcadialife.fk.guard.legacy;

import org.bukkit.plugin.java.JavaPlugin;

public final class ArcadiaGuard extends JavaPlugin {
    @Override public void onEnable() {
        String token=TokenFile.load(System.getProperty("arcadia.forwarding.file"));
        getServer().getPluginManager().registerEvents(new GuardListener(token),this);
        if (token==null) getLogger().severe("Cle proxy absente ou invalide : connexions refusees.");
        else getLogger().info("Garde legacy active : proxy local et jeton requis.");
    }
}
