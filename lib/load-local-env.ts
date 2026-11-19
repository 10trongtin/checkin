import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

/**
 * Loads `.env.local` then `.env` without overriding variables already set in process.env.
 * Mirrors Next.js env precedence for local Vitest runs and CLI scripts.
 */
export function loadLocalEnvFiles(rootDir: string = process.cwd()): void {
  for (const filename of [".env.local", ".env"]) {
    const fullPath = path.resolve(rootDir, filename);
    if (fs.existsSync(fullPath)) {
      dotenv.config({ path: fullPath, quiet: true });
    }
  }
}
