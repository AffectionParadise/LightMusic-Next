import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: 'src/signalEngineEntry.ts',
      formats: ['es'],
      fileName: () => 'signal-engine.mjs',
    },
    outDir: 'dist-signal',
    emptyOutDir: true,
    target: 'chrome120',
    // 不压缩：无需 esbuild，输出稳定也方便核对内嵌资源；单文件较大但 zip 上限 96MB。
    minify: false,
    sourcemap: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
