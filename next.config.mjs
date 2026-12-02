/**
 * Two build targets:
 *  • default          → `next build && next start` (Vercel / any Node host), with security headers
 *  • GITHUB_PAGES=true → fully static site in ./out served from /<repo-name>/ on GitHub Pages
 */
const isPages = process.env.GITHUB_PAGES === "true";
const basePath = isPages ? `/${process.env.PAGES_REPO ?? "glassflow-factory-erp"}` : "";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  ...(isPages
    ? { output: "export", basePath, trailingSlash: true, images: { unoptimized: true } }
    : {
        async headers() {
          return [
            {
              source: "/(.*)",
              headers: [
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "X-Frame-Options", value: "DENY" },
                { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
              ],
            },
          ];
        },
      }),
};
export default nextConfig;
