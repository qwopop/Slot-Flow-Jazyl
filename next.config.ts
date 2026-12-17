import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// Git worktrees (used by the agent orchestrator) symlink node_modules to the main checkout. Turbopack only compiles files
// inside its root, so widen the root to the directory that really holds node_modules; in a normal checkout this is the
// project directory itself and nothing changes.
const projectDir = process.cwd();
const modulesDir = path.join(projectDir, "node_modules");
const workspaceRoot = fs.existsSync(modulesDir) ? path.dirname(fs.realpathSync(modulesDir)) : projectDir;
const rootOverride = workspaceRoot !== projectDir ? { root: workspaceRoot } : {};

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// In CSP, "*" matches only network schemes (http, https, ws, wss). Chrome therefore refused the chat when the page
// embedding it was opened as a local file (file:///C:/.../test.html), which is how owners first try the embed code,
// and when a site builder previews from a blob: or data: URL. List those schemes explicitly.
const WIDGET_FRAME_ANCESTORS = "frame-ancestors * file: blob: data:";

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image (#32): .next/standalone/server.js with only the traced dependencies.
  output: "standalone",
  serverExternalPackages: ["postgres", "unpdf", "mammoth", "imapflow", "mailparser", "nodemailer", "qrcode", "@whiskeysockets/baileys", "libsignal", "ws"],
  outputFileTracingIncludes: { "/[lang]/opengraph-image": ["./assets/fonts/**"] },
  ...(workspaceRoot !== projectDir ? { outputFileTracingRoot: workspaceRoot } : {}),
  turbopack: {
    ...rootOverride,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // OAuth discovery for the MCP connector (#357). Route folders can't start with a dot, so the well-known URLs are rewrites.
  async rewrites() {
    return [
      { source: "/.well-known/oauth-protected-resource", destination: "/api/oauth/protected-resource" },
      { source: "/.well-known/oauth-protected-resource/api/mcp", destination: "/api/oauth/protected-resource" },
      { source: "/.well-known/oauth-authorization-server", destination: "/api/oauth/metadata" },
      { source: "/.well-known/oauth-authorization-server/api/mcp", destination: "/api/oauth/metadata" },
    ];
  },
  async headers() {
    return [
      // Everything except the embeddable chat may not be framed by other sites.
      { source: "/:path((?!widget/).*)", headers: securityHeaders },
      // The website chat is meant to be embedded in customers' websites.
      {
        source: "/widget/:key",
        headers: [
          ...securityHeaders.filter((h) => h.key !== "X-Frame-Options" && h.key !== "Referrer-Policy"),
          { key: "Content-Security-Policy", value: WIDGET_FRAME_ANCESTORS },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      // The admin dashboard URL contains the secret token: never leak it via Referer.
      { source: "/:lang/bot/:token*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};

export default nextConfig;
