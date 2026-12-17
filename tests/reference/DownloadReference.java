import net.doge.catalog.model.NetMusicInfo;
import net.doge.catalog.source.NetResourceSource;
import net.doge.download.DownloadQueue;
import net.doge.download.Task;
import net.doge.download.TaskType;
import net.doge.platform.SimplePath;
import net.doge.playback.AudioQuality;
import net.doge.sdk.service.SdkResourceDetails;
import net.doge.sdk.service.music.info.MusicUrlReq;
import net.doge.platform.Format;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.concurrent.*;

// Run only inside the temporary working directory created by the reference test.
// Exercise the original queue, resolver and writer. Never print signed URLs.
public class DownloadReference {
    public static void main(String[] args) throws Exception {
        PrintStream report = new PrintStream(System.out, true, StandardCharsets.UTF_8);
        System.setOut(new PrintStream(OutputStream.nullOutputStream()));
        System.setErr(new PrintStream(OutputStream.nullOutputStream()));
        ExecutorService pool = Executors.newFixedThreadPool(2);
        int exit = 0;
        try {
            Path root = Files.createDirectory(Path.of("reference-audio").toAbsolutePath());
            SimplePath.downloadMusicPath = root.toString();
            var stages = new ConcurrentHashMap<String, String>();
            // Use Java's original download-quality request, but stop before
            // fillAvailableMusicUrl can substitute a different recording.
            DownloadQueue queue = new DownloadQueue(() -> pool, new SdkResourceDetails(), (song, download) -> {
                stages.put(song.getId(), "resolver");
                String url = MusicUrlReq.getInstance().fetchMusicUrl(song, true);
                if (url == null || url.isBlank()) return;
                stages.put(song.getId(), "transfer");
                song.setDownUrl(url);
                String format = Format.audioSuffix(url);
                if (format != null) song.setDownFormat(format);
                song.setDownQuality(AudioQuality.downQuality);
            });
            AudioQuality.downQuality = "standard".equals(args[0]) ? AudioQuality.STANDARD : AudioQuality.SUPER;
            Task[] tasks = new Task[args.length - 1];
            for (int i = 0; i < tasks.length; ++i) {
                String[] fields = args[i + 1].split(":", -1);
                if (fields.length != 3 || !fields[0].matches("[A-Z]{2}") ||
                        !fields[1].matches("[A-Za-z0-9_-]{1,120}") || !fields[2].matches("([a-fA-F0-9]{32})?"))
                    throw new IllegalArgumentException();
                String id = fields[1];
                NetMusicInfo music = new NetMusicInfo();
                music.setId(id);
                music.setSource(NetResourceSource.class.getField(fields[0]).getInt(null));
                if (!fields[2].isEmpty()) music.setHash(fields[2]);
                music.setName("Track" + i);
                music.setArtist("Reference");
                tasks[i] = new Task(null, TaskType.MUSIC, music);
                queue.start(tasks[i]);
            }
            pool.shutdown();
            if (!pool.awaitTermination(120, TimeUnit.SECONDS)) throw new TimeoutException();
            for (int i = 0; i < tasks.length; ++i) {
                Task task = tasks[i];
                Path saved = Path.of(task.getDest()).toAbsolutePath().normalize();
                NetMusicInfo resource = (NetMusicInfo) task.getResource();
                if (task.isFinished() && root.equals(saved.getParent()) && resource.getId().equals(args[i + 1].split(":")[1])
                        && Files.size(saved) == task.getTotal() && task.getFinished() == task.getTotal()
                        && task.getFinished() > 0) {
                    Files.move(saved, root.resolve(i + ".audio"));
                    report.println("SAVED " + i + " " + task.getFinished());
                } else {
                    report.println("FAILED " + i + " " + stages.getOrDefault(resource.getId(), "metadata"));
                    exit = 1;
                }
            }
        } catch (Throwable error) {
            report.println("ERROR " + error.getClass().getSimpleName());
            exit = 1;
        } finally {
            pool.shutdownNow();
        }
        System.exit(exit);
    }
}
