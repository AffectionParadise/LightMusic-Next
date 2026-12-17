// Run in source-file mode with the compiled LightMusic-Java project on the classpath.
import net.doge.catalog.query.CommonResult;
import java.io.PrintStream;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;
import java.nio.charset.StandardCharsets;
import com.alibaba.fastjson2.JSON;

public class SearchReference {
    static final PrintStream result = new PrintStream(System.out,true,StandardCharsets.UTF_8);
    static final ExecutorService pool=Executors.newFixedThreadPool(3);
    static void check(String route, Supplier<CommonResult<?>> run) {
        pool.submit(()->{
            Map<String,Object> entry=new LinkedHashMap<>();
            entry.put("route",route);
            try {
                CommonResult<?> r=run.get();
                if(r==null || r.data==null) throw new IllegalStateException("Missing response");
                entry.put("count",r.data.size());
                List<String> ids=new ArrayList<>();
                for(Object row:r.data) ids.add(String.valueOf(row.getClass().getMethod("getId").invoke(row)));
                entry.put("ids",ids);
            } catch(Throwable t){
                Throwable root=t;
                while(root.getCause()!=null && root.getCause()!=root) root=root.getCause();
                entry.put("error",root.getClass().getSimpleName());
                entry.put("origin",Arrays.stream(t.getStackTrace()).filter(f->f.getClassName().startsWith("net.doge.sdk.")).map(f->f.getFileName()+"@"+f.getLineNumber()).findFirst().orElse(""));
            }
            result.println("REFERENCE "+JSON.toJSONString(entry));
        });
    }
    public static void main(String[] args) throws Exception {
        System.setOut(new PrintStream(java.io.OutputStream.nullOutputStream()));
        System.setErr(new PrintStream(java.io.OutputStream.nullOutputStream()));
        String term=args.length>0?args[0]:"周杰伦";
        int page=args.length>1?Integer.parseInt(args[1]):1;
        check("FS.music",() -> net.doge.sdk.service.music.search.impl.musicsearch.FsMusicSearchReq.getInstance().searchMusic(term,page,30));
        Thread.sleep(1200);
        check("FS.playlist",() -> net.doge.sdk.service.playlist.search.impl.FsPlaylistSearchReq.getInstance().searchPlaylists(term,page,30));
        Thread.sleep(1200);
        check("FS.user",() -> net.doge.sdk.service.user.search.impl.FsUserSearchReq.getInstance().searchUsers(term,page,30));
        check("BI.user",() -> net.doge.sdk.service.user.search.impl.BiUserSearchReq.getInstance().searchUsers(term,page));
        if (page == 1) {
            check("QS.artist",() -> net.doge.sdk.service.artist.search.impl.QsArtistSearchReq.getInstance().searchArtists(term,page,30));
            check("DB.album",() -> net.doge.sdk.service.album.search.impl.DbAlbumSearchReq.getInstance().searchAlbums(term,page,30));
            check("QS.album",() -> net.doge.sdk.service.album.search.impl.QsAlbumSearchReq.getInstance().searchAlbums(term,page,30));
            check("QS.playlist",() -> net.doge.sdk.service.playlist.search.impl.QsPlaylistSearchReq.getInstance().searchPlaylists(term,page,30));
            check("HK.mv",() -> net.doge.sdk.service.mv.search.impl.HkMvSearchReq.getInstance().searchMvs(term,page,30));
            check("YY.mv",() -> net.doge.sdk.service.mv.search.impl.YyMvSearchReq.getInstance().searchMvs(term,page,30, "0"));
            check("XM.programSearch",() -> net.doge.sdk.service.music.search.impl.musicsearch.XmMusicSearchReq.getInstance().searchProgram(term,page,30));
            check("XM.user",() -> net.doge.sdk.service.user.search.impl.XmUserSearchReq.getInstance().searchUsers(term,page,30));
            check("HK.user",() -> net.doge.sdk.service.user.search.impl.HkUserSearchReq.getInstance().searchUsers(term,page,30));
            check("DB.user",() -> net.doge.sdk.service.user.search.impl.DbUserSearchReq.getInstance().searchUsers(term,page,30));
            check("XM.radio",() -> net.doge.sdk.service.radio.search.impl.XmRadioSearchReq.getInstance().searchRadios(term,page,30));
            check("DB.radio",() -> net.doge.sdk.service.radio.search.impl.DbRadioSearchReq.getInstance().searchRadios(term,page,30));
            check("DB.radio.books",() -> net.doge.sdk.service.radio.search.impl.DbRadioSearchReq.getInstance().searchBookRadios(term,page,30));
            check("DB.radio.games",() -> net.doge.sdk.service.radio.search.impl.DbRadioSearchReq.getInstance().searchGameRadios(term,page,30));
        }
        pool.shutdown();
        if(!pool.awaitTermination(100,TimeUnit.SECONDS)) {pool.shutdownNow(); System.exit(1);}
        System.exit(0);
    }
}
