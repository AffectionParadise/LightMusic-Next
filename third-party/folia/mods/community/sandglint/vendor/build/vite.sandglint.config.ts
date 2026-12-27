import { defineConfig } from 'vite';

// 流麻闪粉 Folia 引擎：只打一个 ES 模块，动态 import('./sandglint/render') 内联进
// 同一个文件（Folia 模组只加载 vendor/sandglint-engine.mjs 一个入口）。
export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: 'src/sandglintEngineEntry.ts',
      formats: ['es'],
      fileName: () => 'sandglint-engine.mjs',
    },
    outDir: 'dist-sandglint',
    emptyOutDir: true,
    target: 'chrome120',
    // 不压缩：保留可核对的源码与着色器，构建确定，也不需要 esbuild 压缩。
    minify: false,
    sourcemap: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
