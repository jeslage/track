import type { NextConfig } from "next";

const config: NextConfig = {
  // Internal packages export TypeScript source.
  transpilePackages: ["@track/auth", "@track/core", "@track/db", "@track/mail", "@track/server", "@track/sync"],
};

export default config;
