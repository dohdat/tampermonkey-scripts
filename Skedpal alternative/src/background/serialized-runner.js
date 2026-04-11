export function createSerializedAsyncRunner(task) {
  let activePromise = null;
  return () => {
    if (activePromise) {return activePromise;}
    const promise = Promise.resolve()
      .then(task)
      .finally(() => {
        if (activePromise === promise) {
          activePromise = null;
        }
      });
    activePromise = promise;
    return promise;
  };
}
