import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();

const config: NextConfig = {
  // Internal packages export TypeScript source.
  transpilePackages: [
    "@track/auth",
    "@track/core",
    "@track/db",
    "@track/mail",
    "@track/server",
    "@track/shared",
    "@track/sync",
  ],
};

export default withNextIntl(config);
