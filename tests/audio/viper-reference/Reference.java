import com.github.unidbg.AndroidEmulator;
import com.github.unidbg.Module;
import com.github.unidbg.arm.backend.Unicorn2Factory;
import com.github.unidbg.linux.android.AndroidEmulatorBuilder;
import com.github.unidbg.linux.android.AndroidResolver;
import com.github.unidbg.pointer.UnidbgPointer;
import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

// Offline ARM32 test host. Offsets use the public Android 4.4 32-bit
// audio_effect_library_t, effect_interface_t and effect_config_t ABI.
// No driver is included, installed or linked into the application.
public class Reference {
  final AndroidEmulator emu;
  final UnidbgPointer lib, uuid, handlePtr, inputBuf, outputBuf, input, output, cmd, size, reply;
  UnidbgPointer effect, api;
  final int rate;
  final static int block=512;
  UnidbgPointer alloc(int bytes){return emu.getMemory().malloc(bytes,true).getPointer();}
  int call(UnidbgPointer table,int offset,Object...args) {
    long address = table.getPointer(offset).peer;
    return Module.emulateFunction(emu,address,args).intValue();
  }
  static void ok(String name,int code){if (code!=0) throw new IllegalStateException(name+"="+code);}
  Reference(int hz)throws Exception {
    rate=hz;
    emu=AndroidEmulatorBuilder.for32Bit().setProcessName("audio.bench").setRootDir(new File("android")).addBackendFactory(new Unicorn2Factory(true)).build();
    emu.getMemory().setLibraryResolver(new AndroidResolver(23));
    Module driver=emu.loadLibrary(new File("reference.so"),true);
    lib=UnidbgPointer.pointer(emu,driver.findSymbolByName("AELI").getAddress());
    System.out.println(lib.getPointer(8).getString(0)+" / "+lib.getPointer(12).getString(0));
    uuid=alloc(16);
    uuid.setInt(0,0x41d3c987);uuid.setShort(4,(short)0xe6cf);uuid.setShort(6,(short)0x11e3);uuid.setShort(8,(short)0xa88a);
    uuid.write(10, java.util.HexFormat.of().parseHex("11aba5d5c51b"),0,6);
    handlePtr=alloc(4); inputBuf=alloc(8); outputBuf=alloc(8); input=alloc(4*block); output=alloc(4*block);cmd=alloc(65536);size=alloc(4);reply=alloc(1024);
    inputBuf.setInt(0,block);inputBuf.setPointer(4,input); outputBuf.setInt(0,block);outputBuf.setPointer(4,output);
  }
  void command(int id,int length) {
    size.setInt(0,4);reply.setInt(0,-9999);
    ok("command "+id,call(api,4,effect,id,length,length==0?0:cmd,size,reply));
    ok("reply "+id+" for "+cmd.getInt(12),reply.getInt(0));
  }
  void param(int key,int...vals) {
    cmd.setInt(0,0);cmd.setInt(4,4);cmd.setInt(8,4*vals.length);cmd.setInt(12,key);
    for(int i=0;i<vals.length;i++)cmd.setInt(16+4*i,vals[i]);
    command(5,16+4*vals.length);
  }
  int get(int key){
    cmd.setInt(0,0);cmd.setInt(4,4);cmd.setInt(8,4);cmd.setInt(12,key);
    size.setInt(0,20);reply.clear(20);
    ok("get "+key,call(api,4,effect,8,16,cmd,size,reply));
    ok("get status",reply.getInt(0));
    return reply.getInt(16);
  }
  void start(int type) {
    ok("create",call(lib,16,uuid,0,1,handlePtr));
    effect=handlePtr.getPointer(0);api=effect.getPointer(0);
    command(0,0);
    cmd.clear(64);
    for(int offset:new int[]{0,32}) {
      cmd.setInt(offset+8,rate);cmd.setInt(offset+12,3);
      cmd.setByte(offset+28,(byte)1);cmd.setByte(offset+29,(byte)(offset==0?1:0));cmd.setShort(offset+30,(short)63);
    }
    command(1,64);
    param(65537,type);
    if(type==2){param(65606,100);param(65607,100);}
  }
  void enable(){
    param(36868,1);command(3,0);param(36867,1);
  }
  void close(){
    command(4,0);ok("release",call(lib,20,effect));
  }
  byte[] process(byte[] in) {
    byte[] out=new byte[in.length];
    for(int i=0;i<in.length;i+=4*block) {
      input.write(0,in,i,4*block);
      output.clear(4*block);
      ok("process",call(api,0,effect,inputBuf,outputBuf));
      output.read(0,out,i,4*block);
    }
    return out;
  }
  public static void main(String[] args)throws Exception{
    String expected="DAE7110BC8843C99DBC9A3040FF01885DE10876651BE99323E64E0FE8D21DF0B";
    byte[] digest=MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(Path.of("reference.so")));
    if (!HexFormat.of().formatHex(digest).equalsIgnoreCase(expected)) throw new IOException("unexpected driver");
    Reference bench=new Reference(48000);
    Files.createDirectories(Path.of("ref"));
    byte[] in=Files.readAllBytes(Path.of("in.pcm"));
    if(in.length!=147456*4 && in.length!=576000*4)throw new IOException("unexpected audio length");
    int first=args.length>0?Integer.parseInt(args[0]):0;
    int count=args.length>1?Integer.parseInt(args[1]):Integer.MAX_VALUE;
    try{
      for(String row:Files.readAllLines(Path.of("full.txt")).stream().skip(first).limit(count).toList()){
        String[] p=row.split(" ");
        if(!p[0].matches("[A-Za-z0-9-]+"))throw new IOException("invalid case");
        Path output=Path.of("ref",p[0]+".pcm");
        if (Files.exists(output))throw new IOException("use a fresh output directory");
        long t=System.nanoTime();
        bench.start(Integer.parseInt(p[1]));
        for(int j=2;j<p.length;j++){
          int[] v=Arrays.stream(p[j].split(",")).mapToInt(Integer::parseInt).toArray();
          if(v.length<2||v.length>2049)throw new IOException("invalid parameter length");
          bench.param(v[0],Arrays.copyOfRange(v,1,v.length));
        }
        bench.enable();
        if(bench.get(32776)!=48000||bench.get(32771)!=1||bench.get(32773)!=1)throw new IOException("bad driver state");
        byte[] out=bench.process(in);
        if(p[0].startsWith("ir"))System.out.println("IR ID "+bench.get(32778));
        bench.close();
        Files.write(output,out,StandardOpenOption.CREATE_NEW);
        System.out.println("OK "+p[0]+" "+(System.nanoTime()-t)/1000000);
      }
    }finally {bench.emu.close();}
  }
}
