import { existsSync } from 'node:fs'
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js'

const previewBuild = process.env.TEABLE_PREVIEW === '1' && existsSync('./.teable/preview-source-loader.cjs')

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // GRIDLOCK's local semantic model: the ONNX runtime loads its WebAssembly from its own package, and the model files are
  // read at runtime, so both must be copied into the server output.
  serverExternalPackages: ['onnxruntime-web', '@huggingface/tokenizers'],
  outputFileTracingIncludes: {
    '/**': [
      './data/models/all-MiniLM-L6-v2/*.json',
      // One character after "part-" keeps the parts and leaves out their .br.base64 archives.
      './data/models/all-MiniLM-L6-v2/*.onnx.part-?',
      './node_modules/onnxruntime-web/dist/ort.node.min.*',
      './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
      './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
    ],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  devIndicators: false,
  allowedDevOrigins: ['**.*'],
  logging: {
    browserToTerminal: 'error',
  },
  env: {
    NEXT_PUBLIC_TEABLE_PREVIEW: previewBuild ? '1' : '0',
  },
  ...(previewBuild ? {
    outputFileTracingRoot: process.cwd(),
    turbopack: {
      root: process.cwd(),
      rules: Object.fromEntries(['*.tsx', '*.jsx', '*.js'].map((pattern) => [pattern, {
        condition: { not: 'foreign' },
        loaders: [{ loader: './.teable/preview-source-loader.cjs', options: { projectDir: process.cwd() } }],
      }])),
    },
  } : {}),
}

// tsconfig.teable.json exists only in the Teable sandbox (injected, gitignored);
// the dev-phase guard keeps production builds on the app's own tsconfig.
export default (phase) =>
  phase === PHASE_DEVELOPMENT_SERVER && existsSync('./tsconfig.teable.json')
    ? {
        ...nextConfig,
        typescript: { ...nextConfig.typescript, tsconfigPath: 'tsconfig.teable.json' },
      }
    : nextConfig
