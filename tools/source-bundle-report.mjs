// Pre-publish guard: `devvit publish` zips every project file that is not
// matched by .gitignore / `sourceIgnores`, and a single huge stray file (e.g. a
// 268 MB installer) makes the S3 source upload die with ECONNRESET/Headers
// Timeout. This mirrors the CLI's ignore rules (@devvit/cli/dist/util/
// getAppSourceZip.js) and fails when the review bundle gets too large.
import fs from 'node:fs/promises';
import path from 'node:path';
import ignore from 'ignore';

const ALWAYS_IGNORED = ['node_modules', '.env', '.git'];
const MAX_TOTAL_MB = 50;
const MAX_FILE_MB = 20;

const root = process.cwd();

const gitignore = await fs.readFile(path.join(root, '.gitignore'), 'utf-8');
const matcher = ignore().add([
  ...gitignore.split(/\r?\n/).map((line) => line.trim()),
  ...ALWAYS_IGNORED,
]);

const config = JSON.parse(await fs.readFile(path.join(root, 'devvit.json'), 'utf-8'));
if (Array.isArray(config.sourceIgnores)) {
  matcher.add(config.sourceIgnores);
}
matcher.add(ALWAYS_IGNORED);

let total = 0;
let count = 0;
const included = [];
const excluded = [];

const walk = async (dir, rel = '') => {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const relative = rel ? `${rel}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    const stat = await fs.stat(full).catch(() => null);
    if (!stat) continue;

    if (matcher.ignores(relative)) {
      if (stat.isFile() && stat.size > 5 * 1024 * 1024) {
        excluded.push({ path: relative, mb: stat.size / 1048576 });
      }
      continue;
    }

    if (entry.isDirectory()) {
      await walk(full, relative);
    } else if (entry.isFile()) {
      total += stat.size;
      count += 1;
      if (stat.size > 1024 * 1024) {
        included.push({ path: relative, mb: stat.size / 1048576 });
      }
    }
  }
};

await walk(root);

const totalMb = total / 1048576;
const largest = included.sort((a, b) => b.mb - a.mb).slice(0, 5);
const oversized = largest.filter((file) => file.mb > MAX_FILE_MB);

console.log(`source bundle: ${count} files, ${totalMb.toFixed(1)} MB`);
if (largest.length > 0) {
  console.log(
    'largest included:',
    largest.map((file) => `${file.path} (${file.mb.toFixed(1)} MB)`)
  );
}
if (excluded.length > 0) {
  console.log(
    'ignored (>5 MB):',
    excluded.map((file) => `${file.path} (${file.mb.toFixed(1)} MB)`)
  );
}

if (totalMb > MAX_TOTAL_MB || oversized.length > 0) {
  console.error(
    `\nSource bundle too large for a reliable publish (limit ${MAX_TOTAL_MB} MB total, ${MAX_FILE_MB} MB per file).`
  );
  console.error('Add the offending paths to .gitignore or `sourceIgnores` in devvit.json.');
  process.exit(1);
}
