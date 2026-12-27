import { defineConfig } from 'vite';

// 只给糖果飞行引擎打包：单文件 ESM，three 全部内联，供 Folia 模组 vendor 使用。
// 字体替身由修改过的 candyPrint.ts 直接 import '../candyFont'，不再用解析期插件。
export default defineConfig({
    publicDir: false,
    build: {
        lib: {
            entry: 'src/candyEngineEntry.ts',
            formats: ['es'],
            fileName: () => 'candy-engine.mjs',
        },
        outDir: 'dist-candy',
        emptyOutDir: true,
        target: 'chrome120',
        minify: 'esbuild',
        sourcemap: false,
        assetsInlineLimit: 0,
        rollupOptions: {
            output: { inlineDynamicImports: true },
        },
    },
});
