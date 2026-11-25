import {
  CALENDAR_PATTERN_EXTRA_MOTIFS,
  CALENDAR_PATTERN_INNER_MOTIFS,
  CALENDAR_PATTERN_MOTIF_LAYOUT,
  CALENDAR_PATTERN_SPRITE_CUTS,
  CALENDAR_PATTERN_TILE
} from "../core/constants.js";
import { HALF, ONE, ONE_HUNDRED, TWO, ZERO } from "./constants.js";
import { hashString } from "./utils.js";

function buildPatternMotif(edges, { sprite, scale, offset, inlineFraction, tier }) {
  const { width: tileWidth, height: tileHeight } = CALENDAR_PATTERN_TILE;
  const start = edges[sprite];
  const width = edges[sprite + ONE] - start;
  const motif = document.createElement("span");
  motif.className = "calendar-event-pattern-motif";
  motif.setAttribute("data-test-skedpal", "calendar-event-pattern-motif");
  motif.style.setProperty("--calendar-pattern-motif-scale", String(scale));
  motif.style.setProperty("--calendar-pattern-motif-offset", String(offset));
  motif.style.setProperty("--calendar-pattern-motif-aspect", String(width / tileHeight));
  motif.style.setProperty("--calendar-pattern-sprite-size", `${tileWidth / width * ONE_HUNDRED}%`);
  motif.style.setProperty("--calendar-pattern-sprite-position", `${start / (tileWidth - width) * ONE_HUNDRED}%`);
  if (inlineFraction !== undefined) {
    motif.classList.add("calendar-event-pattern-motif--extra");
    motif.setAttribute("data-calendar-pattern-extra-tier", tier);
    motif.style.setProperty("--calendar-pattern-motif-inline-fraction", String(inlineFraction));
  }
  return motif;
}

function appendExtraMotifs(overlay, edges, layout) {
  CALENDAR_PATTERN_EXTRA_MOTIFS.forEach(({ slot, scale, offset, nudge, tier }) => {
    const nearby = layout[slot];
    const spriteCount = edges.length - ONE;
    const opposite = {
      sprite: (nearby.sprite + ONE) % spriteCount,
      scale,
      offset: nearby.offset < ZERO ? offset : -offset,
      inlineFraction: (slot + HALF + nudge) / layout.length,
      tier
    };
    overlay.appendChild(buildPatternMotif(edges, opposite));

    CALENDAR_PATTERN_INNER_MOTIFS.forEach(({ progress, scaleFactor, nudge, tier }, index) => {
      overlay.appendChild(buildPatternMotif(edges, {
        sprite: (opposite.sprite + ONE + index) % spriteCount,
        scale: (nearby.scale + (opposite.scale - nearby.scale) * progress) * scaleFactor,
        offset: nearby.offset + (opposite.offset - nearby.offset) * progress,
        inlineFraction: opposite.inlineFraction + nudge,
        tier
      }));
    });
  });
}

function appendPatternMotifs(overlay, event, cuts) {
  const seed = hashString(`${event.taskId}:${event.occurrenceId || event.start.getTime()}`);
  const edges = [ZERO, cuts.first, cuts.second, CALENDAR_PATTERN_TILE.width];
  const spriteCount = edges.length - ONE;
  const slotCount = CALENDAR_PATTERN_MOTIF_LAYOUT.length;
  const spriteSeed = Math.floor(seed / slotCount);
  const reverse = spriteSeed % TWO;
  overlay.classList.add("calendar-event-pattern--scattered");

  const layout = CALENDAR_PATTERN_MOTIF_LAYOUT.map((_, slot) => {
    const layoutIndex = reverse ? slotCount - ONE - slot : slot;
    const { scale, offset } = CALENDAR_PATTERN_MOTIF_LAYOUT[(layoutIndex + seed) % slotCount];
    return { sprite: (spriteSeed + slot) % spriteCount, scale, offset };
  });
  layout.forEach((placement) => overlay.appendChild(buildPatternMotif(edges, placement)));
  appendExtraMotifs(overlay, edges, layout);
}

export function appendCalendarEventPattern(block, event) {
  const pattern = event.calendarPattern;
  if (!pattern) {return;}
  block.dataset.calendarPattern = pattern;
  const overlay = document.createElement("span");
  overlay.className = "calendar-event-pattern";
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("data-test-skedpal", "calendar-event-pattern");
  const cuts = CALENDAR_PATTERN_SPRITE_CUTS[pattern];
  if (cuts) {appendPatternMotifs(overlay, event, cuts);}
  block.appendChild(overlay);
}
