import { cloneZoneUsage } from "./zone-utils.js";
import { resolvePlacementNextSlots } from "./placement-slot-state.js";

function updateSequentialStateForPinned(task, placements, parentState, sequentialInfoById, buildSequentialState) {
  if (!placements.length) {return;}
  const info = sequentialInfoById.get(task.id);
  const ancestors = info?.ancestors || [];
  if (!ancestors.length) {return;}
  const result = { success: true, placements };
  ancestors.forEach((ancestor) => {
    const current = parentState.get(ancestor.id) || {
      failed: false,
      lastEnd: null,
      scheduledOne: false
    };
    parentState.set(ancestor.id, buildSequentialState(current, ancestor.mode, result));
  });
}

function seedSequentialStateForPinnedTasks(
  parentState,
  pinnedState,
  sequentialInfoById,
  buildSequentialState
) {
  if (!pinnedState?.pinnedTaskIdSet?.size) {return;}
  pinnedState.pinnedTaskIdSet.forEach((taskId) => {
    const placements = pinnedState.pinnedByTaskId?.get(taskId) || [];
    updateSequentialStateForPinned(
      { id: taskId },
      placements,
      parentState,
      sequentialInfoById,
      buildSequentialState
    );
  });
}

function createLoopState(slots, zoneContext) {
  return {
    workingSlots: slots,
    zoneUsage: zoneContext?.usage ? cloneZoneUsage(zoneContext.usage) : null,
    zoneById: zoneContext?.zoneById || null
  };
}

function buildZonePlacementOptions(loopState) {
  return {
    zoneById: loopState.zoneById,
    zoneUsage: loopState.zoneUsage
  };
}

function updateZoneUsage(loopState, nextZoneUsage) {
  if (nextZoneUsage) {
    loopState.zoneUsage = nextZoneUsage;
  }
}

function buildEffectiveBusy(task, busy, scheduledPlacements, buildTaskBusy) {
  if (typeof buildTaskBusy !== "function") {
    return busy;
  }
  return buildTaskBusy(task, busy, scheduledPlacements);
}

function applySequentialResult(sequentialResult, collections, loopState, parentState) {
  if (sequentialResult.success) {
    collections.scheduled.push(...sequentialResult.placements);
    loopState.workingSlots = sequentialResult.nextSlots;
    updateZoneUsage(loopState, sequentialResult.nextZoneUsage);
  } else if (sequentialResult.ignored) {
    collections.ignored.add(sequentialResult.taskId);
  } else if (sequentialResult.blocked) {
    collections.deferred.add(sequentialResult.taskId);
  } else {
    collections.unscheduled.add(sequentialResult.taskId);
  }
  sequentialResult.nextStates?.forEach(({ ancestorId, state }) => {
    parentState.set(ancestorId, state);
  });
}

function applyPlacementResult(
  task,
  result,
  collections,
  loopState,
  applyPlacementsToSlots
) {
  if (result.success) {
    collections.scheduled.push(...result.placements);
    loopState.workingSlots = resolvePlacementNextSlots(
      result,
      loopState.workingSlots,
      applyPlacementsToSlots
    );
    updateZoneUsage(loopState, result.nextZoneUsage);
  } else if (result.ignored) {
    collections.ignored.add(task.id);
  } else {
    collections.unscheduled.add(task.id);
  }
}

function handlePinnedCandidate(task, pinnedState, parentState, sequentialInfoById, buildSequentialState) {
  if (!pinnedState.pinnedOccurrenceSet.has(task.occurrenceId)) {return false;}
  const pinnedPlacementsForTask =
    pinnedState.pinnedByOccurrence.get(task.occurrenceId) || [];
  updateSequentialStateForPinned(
    task,
    pinnedPlacementsForTask,
    parentState,
    sequentialInfoById,
    buildSequentialState
  );
  return true;
}

export function runSchedulingLoop({
  sortedCandidates,
  slots,
  now,
  busy,
  sequentialInfoById,
  pinnedState,
  initialUnscheduled,
  handleSequentialTask,
  placeTaskInSlots,
  getAvailableSlotsForTask,
  applyPlacementsToSlots,
  buildSequentialState,
  buildTaskBusy = null,
  zoneContext = null
}) {
  const collections = {
    scheduled: [...pinnedState.scheduled],
    unscheduled: new Set(initialUnscheduled),
    deferred: new Set(),
    ignored: new Set()
  };
  const parentState = new Map();
  const loopState = createLoopState(slots, zoneContext);

  seedSequentialStateForPinnedTasks(parentState, pinnedState, sequentialInfoById, buildSequentialState);

  sortedCandidates.forEach((task) => {
    if (handlePinnedCandidate(task, pinnedState, parentState, sequentialInfoById, buildSequentialState)) {
      return;
    }
    const sequentialResult = handleSequentialTask(task, {
      parentState,
      slots: loopState.workingSlots,
      now,
      busy,
      scheduledPlacements: collections.scheduled,
      buildTaskBusy,
      sequentialInfoById,
      placeTaskInSlots,
      ...buildZonePlacementOptions(loopState)
    });
    if (sequentialResult?.handled) {
      applySequentialResult({ ...sequentialResult, taskId: task.id }, collections, loopState, parentState);
      return;
    }
    const effectiveBusy = buildEffectiveBusy(task, busy, collections.scheduled, buildTaskBusy);
    const availableSlots = getAvailableSlotsForTask(loopState.workingSlots, effectiveBusy, task);
    const result = placeTaskInSlots(task, availableSlots, now, {
      allSlots: loopState.workingSlots,
      busy: effectiveBusy,
      ...buildZonePlacementOptions(loopState)
    });
    applyPlacementResult(
      task,
      result,
      collections,
      loopState,
      applyPlacementsToSlots
    );
  });

  return {
    ...collections,
    slots: loopState.workingSlots,
    zoneUsage: loopState.zoneUsage
  };
}
