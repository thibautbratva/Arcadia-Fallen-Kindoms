package shop.arcadialife.fk.qa;

import com.google.inject.Inject;
import com.velocitypowered.api.event.Subscribe;
import com.velocitypowered.api.event.ResultedEvent.ComponentResult;
import com.velocitypowered.api.event.connection.LoginEvent;
import com.velocitypowered.api.event.connection.PostLoginEvent;
import com.velocitypowered.api.plugin.Plugin;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import net.kyori.adventure.text.Component;
import org.slf4j.Logger;
import java.nio.file.*;
import java.util.*;

@Plugin(id="arcadiarecetteversions",name="ArcadiaRecetteVersions",version="0.1.0")
public final class Recette {
    private final ProxyServer server;
    private final Logger log;
    private final UUID requested;
    private final int protocol;

    @Inject public Recette(ProxyServer server,Logger log){
        this.server=server;this.log=log;
        UUID id=null;int v=-1;
        try {
            var f=Path.of("arcadia-recette.properties");
            if(Files.size(f)>1024)throw new IllegalArgumentException("Invalid QA plan");
            var p=new Properties();
            try(var r=Files.newBufferedReader(f)){p.load(r);}
            if(!p.stringPropertyNames().equals(Set.of("uuid","protocol")))throw new IllegalArgumentException("Invalid QA plan");
            var raw=p.getProperty("uuid");
            if(!raw.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))throw new IllegalArgumentException("Invalid UUID");
            v=Integer.parseInt(p.getProperty("protocol"));
            if(v!=5&&v!=47)throw new IllegalArgumentException("Invalid protocol");
            id=UUID.fromString(raw);
        }catch(Exception e){log.error("Invalid local receipt; all logins are denied.");}
        requested=id;protocol=v;
    }
    static boolean accepts(UUID expected,int expectedProtocol,boolean onlineMode,boolean playerOnline,UUID player,int playerProtocol){
        return expected!=null&&(expectedProtocol==5||expectedProtocol==47)&&onlineMode&&playerOnline&&expected.equals(player)&&expectedProtocol==playerProtocol;
    }
    boolean accepts(Player p){
        return accepts(requested,protocol,server.getConfiguration().isOnlineMode(),p.isOnlineMode(),p.getUniqueId(),p.getProtocolVersion().getProtocol());
    }
    @Subscribe public void onLogin(LoginEvent e){
        if(!accepts(e.getPlayer()))e.setResult(ComponentResult.denied(Component.text("Recette Arcadia limitee au profil autorise et a la version Java annoncee.")));
    }
    @Subscribe public void onPostLogin(PostLoginEvent e){
        if(accepts(e.getPlayer()))log.info("ARCADIA_EXPECTED_CLIENT_PROTOCOL_{}",protocol);
    }
}
