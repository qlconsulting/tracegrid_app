import { existsSync } from 'node:fs'
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js'

const previewBuild = process.env.TEABLE_PREVIEW === '1' && existsSync('./.teable/preview-source-loader.cjs')

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  devIndicators: false,
  redirects() {
    return [{ source: '/missions', destination: '/mission', permanent: false }]
  },
  allowedDevOrigins: ['**.*'],
  logging: {
    browserToTerminal: 'error',
  },
  outputFileTracingExcludes: {
    '*': ['./data/models/**', './node_modules/onnxruntime-web/**', './node_modules/@huggingface/**'],
  },
  experimental: {
    serverActions: { bodySizeLimit: '24mb' },
    optimizePackageImports: ['echarts', 'echarts-for-react', 'framer-motion', 'react-globe.gl', 'three'],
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
