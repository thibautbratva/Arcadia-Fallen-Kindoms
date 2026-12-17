package shop.arcadialife.fk.guard.legacy;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.nio.file.Paths;

final class TokenFile {
    private TokenFile() {}

    static String load(String filename) {
        if (filename==null || filename.isEmpty()) return null;
        try {
            Path path=Paths.get(filename);
            if (!path.isAbsolute() || !Files.isRegularFile(path) || Files.size(path)>258) return null;
            byte[] data=new byte[258];
            int len=0;
            try (InputStream input=Files.newInputStream(path)) {
                while (len<data.length) {
                    int got=input.read(data,len,data.length-len);
                    if (got<0) break;
                    len+=got;
                }
                if (input.read()!=-1) return null;
            }
            if (len>0 && data[len-1]=='\n') {
                len--;
                if (len>0 && data[len-1]=='\r') len--;
            }
            if (len<32 || len>256) return null;
            for (int i=0;i<len;i++) if (data[i]<33 || data[i]>126) return null;
            return new String(data,0,len,StandardCharsets.US_ASCII);
        } catch (IOException | InvalidPathException | SecurityException ex) {
            return null;
        }
    }
}
