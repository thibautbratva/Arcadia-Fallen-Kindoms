package shop.arcadialife.fk.edge;
import java.nio.file.*;
import java.util.UUID;
class RosterTest {
    public static void main(String[] args) throws Exception {
        var method=ArcadiaProxy.class.getDeclaredMethod("readRoster",Path.class);method.setAccessible(true);
        var file=Path.of("fixture-roster.csv");
        String a=UUID.randomUUID().toString(),b=UUID.randomUUID().toString(),c=UUID.randomUUID().toString();
        String valid="Staff1,official,"+a+"\nGuest1,guest,"+b+"\nGuest2,guest,"+c+"\n";
        Files.writeString(file,valid);
        Object result=method.invoke(null,file);
        if(!(result instanceof java.util.Map<?,?> m)||m.size()!=3||!m.containsKey("staff1"))throw new AssertionError();
        for(String bad:new String[]{valid.replace("Guest1","sTaFF1"),valid.replace(c,b),valid.replace("official","guest"),
                valid.replace("Guest1","@guest"),valid.replace(c,"bad-id"),valid.replace(b,b.toUpperCase())}){
            Files.writeString(file,bad);
            try {method.invoke(null,file);throw new AssertionError("Invalid roster accepted");}
            catch(java.lang.reflect.InvocationTargetException x){if(!(x.getCause() instanceof IllegalArgumentException))throw x;}
        }
        Files.writeString(file,valid);
        System.out.println("PASS 7 roster checks: parsed, duplicate case, duplicate UUID, no official role, illegal name, bad/case-folded UUID");
    }
}
