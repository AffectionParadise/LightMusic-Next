// Use compiled Java implementations directly. Do not print URLs, cookies or media IDs.
import net.doge.catalog.model.NetMusicInfo;
import net.doge.catalog.model.NetMvInfo;
import net.doge.catalog.source.NetResourceSource;
import net.doge.playback.AudioQuality;
import net.doge.playback.VideoQuality;
import net.doge.sdk.service.music.info.impl.musicurl.*;
import net.doge.sdk.service.mv.info.impl.mvurl.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.net.URI;
import java.util.concurrent.*;

public class MediaReference {
    static String resolve(String route, String id, String hash) throws Exception {
        int source = NetResourceSource.class.getField(route.substring(0, 2)).getInt(null);
        NetMusicInfo song = new NetMusicInfo();
        song.setId(id);
        song.setSource(source);
        song.setHash(hash);
        NetMvInfo mv = new NetMvInfo();
        mv.setId(id);
        mv.setSource(source);
        mv.setBvId(id);
        return switch (route) {
            case "BI.song" -> BiMusicUrlReq.getInstance().fetchMusicUrl(song);
            case "FA.song" -> FaMusicUrlReq.getInstance().fetchMusicUrl(song);
            case "FS.song" -> FsMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "GG.song" -> GgMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "HF.song" -> HfMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "KG.song" -> KgMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "KW.song" -> KwMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "LZ.song" -> LzMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "ME.song" -> MeMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "MG.song" -> MgMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "NC.song" -> NcMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "QI.song" -> QiMusicUrlReq.getInstance().fetchMusicUrl(song);
            case "QQ.song" -> QqMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "QS.song" -> QsMusicUrlReq.getInstance().fetchMusicUrl(song, AudioQuality.STANDARD);
            case "XM.song" -> XmMusicUrlReq.getInstance().fetchMusicUrl(song);
            case "BI.mv" -> BiMvUrlReq.getInstance().fetchMvUrl(mv, VideoQuality.HD);
            case "FA.mv" -> FaMvUrlReq.getInstance().fetchMvUrl(mv);
            case "FS.mv" -> FsMvUrlReq.getInstance().fetchMvUrl(mv, VideoQuality.HD);
            case "HK.mv" -> HkMvUrlReq.getInstance().fetchMvUrl(mv, VideoQuality.HD);
            case "KG.mv" -> KgMvUrlReq.getInstance().fetchMvUrl(mv, VideoQuality.HD);
            case "KW.mv" -> KwMvUrlReq.getInstance().fetchMvUrl(mv);
            case "LZ.mv" -> LzMvUrlReq.getInstance().fetchMvUrl(mv);
            case "NC.mv" -> NcMvUrlReq.getInstance().fetchMvUrl(mv, VideoQuality.HD);
            case "QI.mv" -> QiMvUrlReq.getInstance().fetchMvUrl(mv, VideoQuality.HD);
            case "QQ.mv" -> QqMvUrlReq.getInstance().fetchMvUrl(mv, VideoQuality.HD);
            case "YY.mv" -> YyMvUrlReq.getInstance().fetchMvUrl(mv, VideoQuality.HD);
            default -> throw new IllegalArgumentException();
        };
    }

    public static void main(String[] args) throws Exception {
        PrintStream result = new PrintStream(System.out, true, StandardCharsets.UTF_8);
        System.setOut(new PrintStream(OutputStream.nullOutputStream()));
        System.setErr(new PrintStream(OutputStream.nullOutputStream()));
        ExecutorService pool = Executors.newFixedThreadPool(3);
        BufferedReader input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        boolean indexed = args.length == 1 && args[0].equals("--indexed");
        java.util.concurrent.atomic.AtomicInteger next = new java.util.concurrent.atomic.AtomicInteger();
        input.lines().forEach(line -> {
            int index = next.getAndIncrement();
            String[] data = line.split(" ", -1);
            if (data.length != 3 || !data[0].matches("[A-Z]{2}\\.(mv|song)") ||
                    !data[1].matches("[A-Za-z0-9_-]{1,120}") || !data[2].matches("([a-fA-F0-9]{32})?")) return;
            pool.submit(() -> {
                String status;
                try {
                    String url = resolve(data[0], data[1], data[2]);
                    status = url == null || url.isBlank() ? "empty" : URI.create(url).getScheme();
                } catch (Throwable error) {
                    while (error.getCause() != null && error.getCause() != error) error = error.getCause();
                    status = error.getClass().getSimpleName();
                }
                result.println("REFERENCE " + (indexed ? index + " " : "") + data[0] + " " + status);
            });
        });
        pool.shutdown();
        if (!pool.awaitTermination(100, TimeUnit.SECONDS)) System.exit(1);
        System.exit(0);
    }
}
