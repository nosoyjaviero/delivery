import path from "node:path";
import { fileURLToPath } from "node:url";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();
const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const isDevelopment = process.env.NODE_ENV !== "production";
const isSingleVendor =
  process.env.NEXT_PUBLIC_VENDOR_MODE?.toUpperCase() === "SINGLE";

const configuredApiImagePatterns = [
  process.env.NEXT_PUBLIC_SERVER_URL,
  process.env.NEXT_PUBLIC_SINGLE_VENDOR_SERVER_URL,
  process.env.NEXT_PUBLIC_SINGLE_VENDOR_REST_URL,
]
  .map((value) => {
    if (!value) return null;

    try {
      const url = new URL(value);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;

      return {
        protocol: url.protocol.slice(0, -1),
        hostname: url.hostname,
        port: url.port,
        pathname: "/**",
      };
    } catch {
      return null;
    }
  })
  .filter(Boolean);

const configuredApiConnectSources = isDevelopment
  ? [
      process.env.NEXT_PUBLIC_SERVER_URL,
      process.env.NEXT_PUBLIC_WS_SERVER_URL,
      process.env.NEXT_PUBLIC_SINGLE_VENDOR_SERVER_URL,
      process.env.NEXT_PUBLIC_SINGLE_VENDOR_WS_SERVER_URL,
      process.env.NEXT_PUBLIC_SINGLE_VENDOR_REST_URL,
    ]
      .map((value) => {
        if (!value) return null;

        try {
          const url = new URL(value);
          if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) {
            return null;
          }
          return url.origin;
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .filter((source, index, sources) => sources.indexOf(source) === index)
  : [];

const contentSecurityPolicy = [
  "default-src 'self'",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "form-action 'self'",
  `img-src 'self' data: blob: https: ${configuredApiConnectSources.filter((source) => source.startsWith("http")).join(" ")}`,
  "font-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline' https:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
  `connect-src 'self' https: wss: ws: ${configuredApiConnectSources.join(" ")}`,
  "frame-src 'self' https:",
  "media-src 'self' data: blob: https:",
  ...(!isDevelopment ? ["upgrade-insecure-requests"] : []),
].join("; ");

const allowedDevOrigins = [
  "localhost",
  "127.0.0.1",
  ...new Set(
    (process.env.ENATEGA_NEXT_ALLOWED_DEV_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  ),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  allowedDevOrigins,
  outputFileTracingRoot: projectRoot,
  outputFileTracingIncludes: {
    "/api/maplibre-worker": [
      "./node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs",
    ],
  },
  distDir: isSingleVendor ? ".next-single" : ".next",
  webpack: (config) => {
    config.module.rules.push({
      test: /\.(woff|woff2|eot|ttf|otf)$/i,
      type: "asset/resource",
      dependency: { not: ["url"] },
    });

    config.ignoreWarnings = [
      ...(config.ignoreWarnings || []),
      {
        module:
          /node_modules[\\/]next-intl[\\/]dist[\\/]esm[\\/]production[\\/]extractor[\\/]format[\\/]index\.js/,
        message: /Parsing of .* for build dependencies failed at 'import\(t\)'/,
      },
    ];

    return config;
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
          // Optional: Add other security headers
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
    ];
  },

  images: {
    // WebP only: AVIF encodes much slower, delaying first-time image loads.
    formats: ["image/webp"],
    minimumCacheTTL: 86400,
    dangerouslyAllowSVG: false,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "images.ctfassets.net",
      },
      {
        protocol: "https",
        hostname: "placehold.co",
      },
      {
        protocol: "https",
        hostname: "plus.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "enatega.com",
      },
      {
        protocol: "https",
        hostname: "www.lifcobooks.com",
      },
      {
        protocol: "https",
        hostname: "images.pexels.com",
      },
      {
        protocol: "https",
        hostname: "upload.wikimedia.org",
      },
      {
        hostname: "example.com",
        protocol: "https",
      },
      {
        protocol: "https",
        hostname: "encrypted-tbn0.gstatic.com",
      },
      {
        protocol: "https",
        hostname: "t4.ftcdn.net",
      },
      {
        protocol: "https",
        hostname: "static.vecteezy.com",
      },
      {
        protocol: "https",
        hostname: "cdn-icons-png.flaticon.com",
      },
      {
        protocol: "https",
        hostname: "flagcdn.com",
      },
      {
        protocol: "https",
        hostname: "images.deliveryhero.io",
      },
      {
        protocol: "https",
        hostname: "enatega-backend.s3.eu-north-1.amazonaws.com",
      },
      {
        protocol: "https",
        hostname: "assets.enatega.com",
      },
      {
        protocol: "https",
        hostname: "*.s3.*.amazonaws.com",
      },
      ...configuredApiImagePatterns,
    ],
  },
};
// export default withPWA(withNextIntl(nextConfig));
export default withNextIntl(nextConfig);
