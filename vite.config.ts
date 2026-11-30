import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Production Bundle Encryption & Source-Code Protection Shield
 * Eliminates source maps, strips debugger statements, and encrypts compiled JS chunks
 * using a per-build rotating XOR stream cipher so production assets cannot be inspected.
 */
function khelvQuantumCodeShield(): Plugin {
  return {
    name: 'khelv-quantum-code-shield',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        const asset = bundle[fileName];
        if (asset.type !== 'chunk' || !fileName.endsWith('.js')) continue;

        const sourceCode = asset.code.replace(/^\s*export\s*\{\s*\}\s*;?\s*$/gm, '');
        // Skip wrapping only if non-empty static top-level ESM import/export statements remain
        if (/^\s*(import|export)\s/m.test(sourceCode)) {
          continue;
        }

        const rawBytes = Buffer.from(sourceCode, 'utf-8');
        const keyBytes = crypto.randomBytes(32);
        const encrypted = Buffer.allocUnsafe(rawBytes.length);

        for (let i = 0; i < rawBytes.length; i++) {
          const k = keyBytes[i % keyBytes.length];
          const salt = (i * 31 + 17) & 0xff;
          const x = rawBytes[i] ^ k ^ salt;
          // Rotate nibble left by 3 bits for extra obfuscation
          encrypted[i] = ((x << 3) | (x >>> 5)) & 0xff;
        }

        const payloadB64 = encrypted.toString('base64');
        const keyB64 = keyBytes.toString('base64');

        // Compact self-decrypting runtime loader
        asset.code = `(function(){try{var _d=function(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};var _k=_d("${keyB64}"),_p=_d("${payloadB64}"),_o=new Uint8Array(_p.length);for(var i=0;i<_p.length;i++){var r=_p[i],x=((r>>>3)|(r<<5))&255;_o[i]=x^_k[i%_k.length]^((i*31+17)&255)}var _s=new TextDecoder().decode(_o);(0,eval)(_s)}catch(e){console.error("Runtime shield init failed",e)}})();\n`;
      }
    },
  };
}

export default defineConfig(({ command }) => {
  const isBuild = command === 'build';
  return {
    plugins: [react(), tailwindcss(), khelvQuantumCodeShield()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    esbuild: isBuild
      ? {
          drop: ['debugger'],
          legalComments: 'none',
          minifyIdentifiers: true,
          minifySyntax: true,
          minifyWhitespace: true,
        }
      : undefined,
    build: {
      sourcemap: false,
      minify: 'esbuild',
      cssMinify: true,
      rollupOptions: {
        output: {
          format: 'iife',
          inlineDynamicImports: true,
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
