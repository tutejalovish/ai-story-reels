import fs from 'node:fs';
import path from 'node:path';
import { config, series } from './config.js';

const EMPTY = { arc: null, history: [] };

export function loadState() {
  try {
    return JSON.parse(fs.readFileSync(config.paths.state, 'utf8'));
  } catch {
    return structuredClone(EMPTY);
  }
}

export function saveState(state) {
  fs.mkdirSync(path.dirname(config.paths.state), { recursive: true });
  const tmp = `${config.paths.state}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, config.paths.state);
}

/** What the next episode should be: a new story or the next part of the running one. */
export function nextEpisodePlan(state) {
  const arc = state.arc;
  if (!arc || arc.partsDone >= series.partsPerStory) {
    const pastTitles = state.history.map((h) => h.title);
    return { part: 1, totalParts: series.partsPerStory, storyTitle: null, previousParts: [], pastTitles };
  }
  return {
    part: arc.partsDone + 1,
    totalParts: series.partsPerStory,
    storyTitle: arc.title,
    previousParts: arc.summaries,
    pastTitles: [],
  };
}

export function recordEpisode(state, episode, record) {
  if (episode.part === 1 || !state.arc) {
    state.arc = { title: episode.title, partsDone: 0, summaries: [] };
  }
  state.arc.partsDone = episode.part;
  state.arc.summaries.push(`Part ${episode.part}: ${episode.summary}`);
  state.history.push({ ...record, title: episode.title, part: episode.part });
  if (state.history.length > 500) state.history = state.history.slice(-500);
}
