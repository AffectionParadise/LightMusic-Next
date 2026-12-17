import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import net.doge.catalog.model.NetMusicInfo;
import net.doge.catalog.source.NetResourceSource;
import net.doge.sdk.service.music.info.impl.musicinfo.MeMusicInfoReq;

// Compare the original adapter without writing or printing audience messages.
class MeLyricsReference {
    public static void main(String[] ids) throws Exception {
        for (String id : ids) {
            NetMusicInfo song = new NetMusicInfo();
            song.setSource(NetResourceSource.ME);
            song.setId(id);
            MeMusicInfoReq.getInstance().fillLyric(song);
            if (!song.hasLyric() || !"".equals(song.getTrans()) || !"".equals(song.getRoma()))
                throw new IllegalStateException("Missing or unexpected tracks");
            byte[] lrc = song.getLyric().getBytes(StandardCharsets.UTF_8);
            System.out.println("LRC " + HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(lrc)));
        }
        System.exit(0);
    }
}
