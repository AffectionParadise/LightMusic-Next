import net.doge.catalog.model.NetMusicInfo;
import net.doge.library.metadata.MediaUtil;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;

// Run the original completion hook on isolated fixtures. Supplying the decoded
// album image directly avoids touching the installed Java player's cover cache.
class DownloadMetadataReference {
    public static void main(String[] args) throws Exception {
        BufferedImage cover = ImageIO.read(new File(args[0]));
        NetMusicInfo song = new NetMusicInfo() {
            @Override public boolean hasAlbumImage() { return true; }
            @Override public BufferedImage getAlbumImage() { return cover; }
        };
        song.setName(args[1]);
        song.setArtist(args[2]);
        song.setAlbumName(args[3]);
        for (int i = 4; i < args.length; i++)
            MediaUtil.writeAudioFileInfo(args[i], song);
    }
}
