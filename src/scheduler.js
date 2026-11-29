import cron from 'node-cron';
import { config } from './config.js';
import { runEpisode } from './run.js';
import { log } from './util.js';

let busy = false;

async function job() {
  if (busy) {
    log('Previous episode still running, skipping this slot');
    return;
  }
  busy = true;
  try {
    const r = await runEpisode();
    log(`Episode done: ${r.episode.title} part ${r.episode.part}`, JSON.stringify(r.posted));
  } catch (e) {
    log(`Episode failed: ${e.stack || e.message}`);
  } finally {
    busy = false;
  }
}

if (!cron.validate(config.schedule.cron)) {
  console.error(`Invalid POST_CRON: ${config.schedule.cron}`);
  process.exit(1);
}
cron.schedule(config.schedule.cron, job, { timezone: config.schedule.timezone });
log(`Scheduler started: "${config.schedule.cron}" (${config.schedule.timezone})`);
