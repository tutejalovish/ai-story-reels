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

const styleById = (id) => series.styles.find((s) => s.id === id);

/** Rotate through the styles so every new story has a different genre and look. */
function nextStyle(state) {
  const used = state.history.filter((h) => h.part === 1 && !h.standalone).map((h) => h.styleId);
  const lastId = used[used.length - 1];
  const lastIndex = series.styles.findIndex((s) => s.id === lastId);
  return series.styles[(lastIndex + 1) % series.styles.length];
}

/** What the next episode should be: a new story or the next part of the running one. */
export function nextEpisodePlan(state) {
  const arc = state.arc;
  if (!arc || arc.partsDone >= series.partsPerStory) {
    const style = nextStyle(state);
    const pastTitles = state.history.map((h) => h.title);
    return {
      part: 1,
      totalParts: series.partsPerStory,
      storyTitle: null,
      previousParts: [],
      pastTitles,
      style,
      characters: style.characters || null,
    };
  }
  return {
    part: arc.partsDone + 1,
    totalParts: series.partsPerStory,
    storyTitle: arc.title,
    previousParts: arc.summaries,
    pastTitles: [],
    style: styleById(arc.styleId) || series.styles[0],
    characters: arc.characters || null,
  };
}

/** A one-off complete story in a single reel; it does not touch the running series. */
export function standalonePlan(state, styleId, topic = null) {
  const style = styleById(styleId);
  if (!style) throw new Error(`Unknown style: ${styleId}`);
  return {
    part: 1,
    totalParts: 1,
    standalone: true,
    storyTitle: null,
    previousParts: [],
    pastTitles: state.history.map((h) => h.title),
    style,
    characters: style.characters || null,
    scenes: 8,
    topic,
  };
}

export function recordEpisode(state, episode, record) {
  if (episode.standalone) {
    state.history.push({ ...record, title: episode.title, part: 1, styleId: episode.styleId, standalone: true });
    return;
  }
  if (episode.part === 1 || !state.arc) {
    state.arc = {
      title: episode.title,
      partsDone: 0,
      summaries: [],
      styleId: episode.styleId,
      characters: episode.characters,
    };
  }
  state.arc.partsDone = episode.part;
  state.arc.summaries.push(`Part ${episode.part}: ${episode.summary}`);
  state.history.push({ ...record, title: episode.title, part: episode.part, styleId: episode.styleId });
  if (state.history.length > 500) state.history = state.history.slice(-500);
}
