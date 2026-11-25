export function debounce(callback, wait = 0) {
  let timeoutId = null;
  const debounced = function debouncedCallback(...args) {
    const context = this;
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      timeoutId = null;
      callback.apply(context, args);
    }, wait);
  };
  debounced.cancel = () => {
    if (!timeoutId) {return;}
    clearTimeout(timeoutId);
    timeoutId = null;
  };
  return debounced;
}
