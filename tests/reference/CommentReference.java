// Run from comments-reference.mjs with the existing Java classes on the classpath.
import com.alibaba.fastjson2.JSON;
import net.doge.catalog.model.*;
import net.doge.catalog.model.base.NetResource;
import net.doge.catalog.source.NetResourceSource;
import net.doge.i18n.I18n;
import net.doge.sdk.service.comment.CommentReq;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

public class CommentReference {
    static final PrintStream output = new PrintStream(System.out, true, StandardCharsets.UTF_8);

    static NetResource resource(String source, String kind, String id) throws Exception {
        NetResource r = switch (kind) {
            case "album" -> new NetAlbumInfo();
            case "playlist" -> new NetPlaylistInfo();
            case "rank" -> new NetRankInfo();
            case "radio" -> new NetRadioInfo();
            case "video", "clip", "mlog" -> new NetMvInfo();
            default -> new NetMusicInfo();
        };
        if (r instanceof NetMusicInfo t) {
            if (kind.equals("program")) t.setProgramId(id);
            if (id.contains("~")) { t.setHash(id.split("~")[1]); id = id.split("~")[0]; }
        }
        if (r instanceof NetMvInfo t) t.setType(kind.equals("clip") ? 1 : kind.equals("mlog") ? 2 : 0);
        if (r instanceof NetRadioInfo t && id.contains("_")) {
            t.setType(id.startsWith("book_") ? 1 : 2);
            id = id.split("_")[1];
        }
        if (source.equals("FS") && kind.equals("playlist")) id = id.substring(id.indexOf('_') + 1);
        r.getClass().getMethod("setId",String.class).invoke(r,id);
        r.getClass().getMethod("setSource",int.class).invoke(r,NetResourceSource.class.getField(source).getInt(null));
        return r;
    }

    static void compare(String[] p) {
        String cursor = "";
        for (int page = 1; page <= 2; page++) {
            Map<String,Object> row = new LinkedHashMap<>();
            row.put("key", p[0] + "." + page);
            boolean more = false;
            try {
                var r = resource(p[1],p[2],p[4]);
                String type = I18n.getText(p[3].equals("hot") ? "filter.hotComment" : "filter.newComment");
                var result = CommentReq.getInstance().getComments(r, type, page, 30, cursor);
                row.put("total",result.total);
                cursor = result.cursor == null ? "" : result.cursor;
                row.put("cursor",!cursor.isEmpty());
                var entries = new ArrayList<Object[]>();
                for (NetCommentInfo t: result.data) {
                    entries.add(new Object[]{t.isSub(),t.getUsername(),t.getContent(),t.getLikedCount(),t.getLocation(),t.getScore(),t.getUserId(),t.hasProfileUrl(),t.hasTime()});
                }
                row.put("entries",entries);
                more = result.total != null && result.total > page * 30 && !entries.isEmpty();
            } catch (Throwable e) {
                while (e.getCause()!=null && e.getCause()!=e) e=e.getCause();
                row.put("error", e.getClass().getSimpleName());
            }
            output.println("REFERENCE " + Base64.getEncoder().encodeToString(JSON.toJSONBytes(row)));
            if (!more) break;
        }
    }

    public static void main(String[] args) throws Exception {
        System.setOut(new PrintStream(OutputStream.nullOutputStream()));
        System.setErr(new PrintStream(OutputStream.nullOutputStream()));
        var pool = Executors.newFixedThreadPool(3);
        var input = new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8));
        input.lines().forEach(line -> pool.submit(() -> compare(line.split(" "))));
        pool.shutdown();
        boolean done=pool.awaitTermination(240, TimeUnit.SECONDS);
        System.exit(done ? 0 : 2);
    }
}
