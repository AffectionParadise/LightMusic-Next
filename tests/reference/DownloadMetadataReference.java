import net.doge.catalog.model.NetMusicInfo;
import net.doge.library.metadata.MediaUtil;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;

// 在隔离样本上运行原始完成钩子。直接提供解码后的专辑图片，避免接触已安装 Java 播放器的封面缓存。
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
