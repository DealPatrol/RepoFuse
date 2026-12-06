import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.dirname(fileURLToPath(import.meta.url))

function clerkFrontendOrigin(publishableKey) {
  if (!publishableKey) return null

  try {
    const encoded = publishableKey.replace(/^pk_(?:test|live)_/, '')
    const frontendApi = Buffer.from(encoded, 'base64').toString('utf8').replace(/\$$/, '')
    const url = new URL(frontendApi.startsWith('http') ? frontendApi : `https://${frontendApi}`)
    return url.protocol === 'https:' ? url.origin : null
  } catch {
    return null
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the curated repo AGENTS.md under human control. Next.js 16.3+ otherwise
  // re-injects a `nextjs-agent-rules` block into AGENTS.md on every `next dev` run.
  agentRules: false,
  turbopack: {
    root: repoRoot,
  },
  images: {
    unoptimized: true,
  },
  async redirects() {
    // One canonical host for SEO. www, the old admin alias, and the default
    // vercel.app production alias all 301 to the apex, keeping the path.
    // /api/* and /.well-known/* are left alone so any webhook, OAuth, or MCP
    // client still pointed at an alias host keeps working (POSTs and OAuth
    // discovery do not reliably follow redirects).
    const canonicalHost = 'https://repofuse.com'
    const aliasHosts = ['www.repofuse.com', 'admin.repofuse.com', 'repo-app-architect.vercel.app']

    // Rebrand (2026-12-06, Cole t73u): repofuse.com's public front door now serves
    // Sell on Quay (https://sellonquay.com). Only the marketing pages move. Sign-in,
    // /dashboard, /api/* (including the MCP server), /.well-known/*, and the legal
    // pages stay on RepoFuse so existing accounts and MCP clients keep working.
    // Temporary (307) on purpose so it is easy to undo: delete this block to roll back.
    // The host gate covers the production domains and this project's preview URLs.
    const quayHost = {
      type: 'host',
      value: '(?<host>(www\\.|admin\\.)?repofuse\\.com|repo-app-architect-.*\\.vercel\\.app)',
    }
    const quayUtm = 'utm_source=repofuse.com&utm_medium=redirect&utm_campaign=rebrand'
    const quayRedirects = [
      { source: '/', destination: `https://sellonquay.com/?${quayUtm}` },
      { source: '/pricing', destination: `https://sellonquay.com/pricing?${quayUtm}` },
      { source: '/mcp', destination: `https://sellonquay.com/?${quayUtm}` },
    ].map((rule) => ({ ...rule, has: [quayHost], permanent: false }))

    return [...quayRedirects, ...aliasHosts.flatMap((host) => [
      {
        source: '/',
        has: [{ type: 'host', value: host }],
        destination: `${canonicalHost}/`,
        statusCode: 301,
      },
      {
        source: '/:path((?!api/|api$|\\.well-known/).+)',
        has: [{ type: 'host', value: host }],
        destination: `${canonicalHost}/:path`,
        statusCode: 301,
      },
    ])]
  },
  async headers() {
    const configuredClerkOrigin = clerkFrontendOrigin(
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    )
    const clerkSources = [
      'https://*.clerk.accounts.dev',
      'https://clerk.repofuse.com',
      configuredClerkOrigin,
    ].filter(Boolean)

    const contentSecurityPolicy = [
      "default-src 'self'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "img-src 'self' data: blob: https: https://img.clerk.com",
      "font-src 'self' data: https:",
      "style-src 'self' 'unsafe-inline'",
      `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://vercel.live https://va.vercel-scripts.com ${clerkSources.join(' ')} https://challenges.cloudflare.com`,
      `connect-src 'self' https://api.github.com https://github.com https://api.openai.com https://api.anthropic.com https://vitals.vercel-insights.com https://va.vercel-scripts.com https://*.neon.tech https://api.clerk.com ${clerkSources.join(' ')} https://challenges.cloudflare.com`,
      `frame-src ${clerkSources.join(' ')} https://challenges.cloudflare.com`,
      "form-action 'self' https://github.com",
    ].join('; ')

    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: contentSecurityPolicy,
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), geolocation=(), microphone=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
        ],
      },
    ]
  },
}

export default nextConfig
