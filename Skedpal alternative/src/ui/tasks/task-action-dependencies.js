function mergeDependencies(options = {}, defaults = {}) {
  return Object.entries(defaults).reduce((resolved, [key, fallback]) => {
    resolved[key] = options[key] ?? fallback;
    return resolved;
  }, {});
}

export function resolveRepeatOccurrenceDependencies(options = {}, defaults = {}) {
  return mergeDependencies(options, defaults);
}

export function resolveLoadTasksDependencies(options = {}, defaults = {}) {
  return mergeDependencies(options, defaults);
}

export function resolveTaskSubmitDependencies(options = {}, defaults = {}) {
  return mergeDependencies(options, defaults);
}

export function resolveRescheduleDependencies(options = {}, defaults = {}) {
  return mergeDependencies(options, defaults);
}
