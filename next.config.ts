import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The harness reads cached evidence, model outputs and calibration memory from disk.
  outputFileTracingIncludes: {
    "/api/run": ["./data/**/*"],
    "/api/feedback": ["./data/memory/**/*"],
  },
};

export default nextConfig;
