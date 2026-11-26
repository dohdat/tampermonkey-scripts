import {
  CALENDAR_PATTERN_EXTRA_MIN_HEIGHT_REM,
  CALENDAR_PATTERN_EXTRA_MOTIFS,
  CALENDAR_PATTERN_INNER_MOTIFS,
  CALENDAR_PATTERN_MOTIF_LAYOUT,
  CALENDAR_PATTERN_SPRITE_CUTS,
  CALENDAR_PATTERN_TILE
} from "../core/constants.js";
import { HALF, ONE, ONE_HUNDRED, SIXTEEN, TWO, ZERO } from "./constants.js";
import { hashString } from "./utils.js";

let trackedRemSize;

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

function buildPatternMotifLayout(taskId, occurrenceKey, cuts) {
  const seed = hashString(`${taskId}:${occurrenceKey}`);
  const edges = [ZERO, cuts.first, cuts.second, CALENDAR_PATTERN_TILE.width];
  const spriteCount = edges.length - ONE;
  const slotCount = CALENDAR_PATTERN_MOTIF_LAYOUT.length;
  const spriteSeed = Math.floor(seed / slotCount);
  const reverse = spriteSeed % TWO;
  const layout = CALENDAR_PATTERN_MOTIF_LAYOUT.map((_, slot) => {
    const layoutIndex = reverse ? slotCount - ONE - slot : slot;
    const { scale, offset } = CALENDAR_PATTERN_MOTIF_LAYOUT[(layoutIndex + seed) % slotCount];
    return { sprite: (spriteSeed + slot) % spriteCount, scale, offset };
  });
  return { edges, layout };
}

function readCalendarPatternRemSize() {
  const rootStyle = document.defaultView?.getComputedStyle?.(document.documentElement);
  return Number.parseFloat(rootStyle?.fontSize) || SIXTEEN;
}

export function getCalendarPatternRemSize() {
  return trackedRemSize ?? readCalendarPatternRemSize();
}

export function trackCalendarPatternRemSize() {
  const Observer = document.defaultView?.ResizeObserver;
  if (!document.body || !Observer) {return null;}
  trackedRemSize = readCalendarPatternRemSize();
  const probe = document.createElement("span");
  probe.setAttribute("data-test-skedpal", "calendar-pattern-rem-probe");
  probe.setAttribute("aria-hidden", "true");
  const observer = new Observer(([entry]) => {
    const width = entry?.contentRect.width;
    if (width > ZERO && probe.isConnected) {trackedRemSize = width;}
  });
  document.body.appendChild(probe);
  observer.observe(probe);
  return () => {
    observer.disconnect();
    probe.remove();
    trackedRemSize = undefined;
  };
}

function canShowExtraMotifs(pattern, height, remSize) {
  // The card's declared height is an upper bound for the overlay's content height.
  const { default: defaultHeight, shopping } = CALENDAR_PATTERN_EXTRA_MIN_HEIGHT_REM;
  return height >= (pattern === "shopping" ? shopping : defaultHeight) * remSize;
}

export function appendCalendarEventPattern(block, event, height, remSize) {
  const pattern = event.calendarPattern;
  if (!pattern) {return;}
  block.dataset.calendarPattern = pattern;
  const overlay = document.createElement("span");
  overlay.className = "calendar-event-pattern";
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("data-test-skedpal", "calendar-event-pattern");
  const cuts = CALENDAR_PATTERN_SPRITE_CUTS[pattern];
  if (cuts) {
    overlay.classList.add("calendar-event-pattern--scattered");
    const { edges, layout } = buildPatternMotifLayout(
      event.taskId, event.occurrenceId || event.start.getTime(), cuts
    );
    layout.forEach((placement) => overlay.appendChild(buildPatternMotif(edges, placement)));
    if (height && canShowExtraMotifs(pattern, height, remSize ?? getCalendarPatternRemSize())) {
      appendExtraMotifs(overlay, edges, layout);
    }
  }
  block.appendChild(overlay);
}

export function expandCalendarEventPatternForResize(block, height, remSize) {
  const { calendarPattern, eventTaskId, eventOccurrenceId, eventStart } = block.dataset;
  const cuts = CALENDAR_PATTERN_SPRITE_CUTS[calendarPattern];
  if (!cuts || !canShowExtraMotifs(calendarPattern, height, remSize)) {return;}
  const overlay = block.querySelector('[data-test-skedpal="calendar-event-pattern"]');
  if (!overlay || overlay.childElementCount > CALENDAR_PATTERN_MOTIF_LAYOUT.length) {return;}
  const { edges, layout } = buildPatternMotifLayout(
    eventTaskId, eventOccurrenceId || Date.parse(eventStart), cuts
  );
  appendExtraMotifs(overlay, edges, layout);
}
