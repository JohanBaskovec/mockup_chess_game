// Worker thread of scripts/balance.mjs: plays the games whose seeds it receives.
import { parentPort, workerData } from "node:worker_threads";

const sim = await import(workerData.bundle);
parentPort.on("message", (seed) => {
  if (seed === null) {
    parentPort.close();
    return;
  }
  parentPort.postMessage(sim.playGame(seed, workerData.config));
});
