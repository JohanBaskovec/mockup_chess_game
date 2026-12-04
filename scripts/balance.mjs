// Balance simulations: thousands of AI vs AI games in parallel (worker threads), then a report.
// Slow: run it on demand only (`pnpm balance --help`), never in `pnpm test` or the CI.
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const HELP = `Usage: pnpm balance [options]

  --games N        number of games (default 1000)
  --levels A,B     AI levels of Blue and Red: easy, normal, hard (default normal,normal)
  --draft MODE     random: random cards and placements, to measure card value (default)
                   ai: the AI drafts and customizes
  --workers N      parallel games (default: number of CPU cores)
  --max-turns N    draw after this turn (default 120)
  --seed N         seed of the first game; game i uses seed + i (default 1)
  --out DIR        report folder (default reports/balance)
`;

function parseArgs(argv) {
  const options = {
    games: 1000,
    levels: ["normal", "normal"],
    draft: "random",
    workers: availableParallelism(),
    maxTurns: 120,
    seed: 1,
    out: "reports/balance",
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    const next = () => {
      if (value === undefined) throw new Error(`Missing value after ${key}`);
      i++;
      return value;
    };
    switch (key) {
      case "--help":
      case "-h":
        console.log(HELP);
        process.exit(0);
        break;
      case "--games":
        options.games = Number(next());
        break;
      case "--levels":
        options.levels = next().split(",");
        break;
      case "--draft":
        options.draft = next();
        break;
      case "--workers":
        options.workers = Number(next());
        break;
      case "--max-turns":
        options.maxTurns = Number(next());
        break;
      case "--seed":
        options.seed = Number(next());
        break;
      case "--out":
        options.out = next();
        break;
      case "--":
        break;
      default:
        throw new Error(`Unknown option ${key}\n\n${HELP}`);
    }
  }
  const levels = ["easy", "normal", "hard"];
  if (options.levels.length !== 2 || !options.levels.every((l) => levels.includes(l))) {
    throw new Error("--levels expects two of easy, normal, hard, e.g. normal,hard");
  }
  if (!["random", "ai"].includes(options.draft)) throw new Error("--draft expects random or ai");
  if (!(options.games > 0 && options.workers > 0 && options.maxTurns > 0)) {
    throw new Error("--games, --workers and --max-turns must be positive");
  }
  return options;
}

function formatDuration(seconds) {
  const s = Math.round(seconds);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const config = { levels: options.levels, draft: options.draft, maxTurns: options.maxTurns };

  // Bundle the TypeScript simulation code (engine, AI, content) into one ES module.
  const bundle = join(root, "node_modules/.cache/balance/sim.mjs");
  await build({
    entryPoints: [join(root, "packages/ai/sim/balance/index.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    outfile: bundle,
    logLevel: "warning",
  });
  const sim = await import(pathToFileURL(bundle).href);

  const workers = Math.min(options.workers, options.games);
  console.log(
    `${options.games} games, ${config.levels.join(" vs ")}, draft ${config.draft}, ${workers} workers…`,
  );
  const started = performance.now();
  const records = [];
  let nextGame = 0;
  let lastReport = 0;

  await new Promise((resolveAll, reject) => {
    let running = workers;
    for (let w = 0; w < workers; w++) {
      const worker = new Worker(join(root, "scripts/balance-worker.mjs"), {
        workerData: { bundle: pathToFileURL(bundle).href, config },
      });
      const feed = () => {
        if (nextGame < options.games) worker.postMessage(options.seed + nextGame++);
        else worker.postMessage(null);
      };
      worker.on("message", (record) => {
        records.push(record);
        const done = records.length;
        const now = performance.now();
        if (now - lastReport > 5000 || done === options.games) {
          lastReport = now;
          const elapsed = (now - started) / 1000;
          const eta = (elapsed / done) * (options.games - done);
          const blue = records.filter((r) => r.winner === 0).length;
          console.log(
            `  ${done}/${options.games}  ·  Blue ${((blue / done) * 100).toFixed(1)} %  ·  ${formatDuration(elapsed)} elapsed, ~${formatDuration(eta)} left`,
          );
        }
        feed();
      });
      worker.on("error", reject);
      worker.on("exit", () => {
        running--;
        if (running === 0) resolveAll();
      });
      feed();
    }
  });

  records.sort((a, b) => a.seed - b.seed);
  const seconds = (performance.now() - started) / 1000;
  const report = sim.aggregate(records, config, sim.defaultContent, seconds);
  const markdown = sim.renderMarkdown(report);

  const outDir = resolve(root, options.out);
  mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const name = `${stamp}-${config.draft}-${config.levels.join("-")}-${options.games}`;
  writeFileSync(join(outDir, `${name}.md`), markdown);
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ options, report }, null, 2));
  writeFileSync(join(outDir, `${name}.records.json`), JSON.stringify(records));
  console.log(`\n${markdown}`);
  console.log(`Report: ${join(options.out, `${name}.md`)} (raw games in ${name}.records.json)`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
