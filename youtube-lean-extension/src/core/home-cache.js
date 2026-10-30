(function () {
  "use strict";

  const databaseName = "youtube-lean-cache";
  const databaseVersion = 1;
  const storeName = "pages";
  const homeCacheKey = "home";

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      function onSuccess() {
        resolve(request.result);
      }

      function onError() {
        reject(request.error);
      }

      request.onsuccess = onSuccess;
      request.onerror = onError;
    });
  }

  function openCacheDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, databaseVersion);

      function onUpgradeNeeded() {
        if (!request.result.objectStoreNames.contains(storeName)) {
          request.result.createObjectStore(storeName, { keyPath: "key" });
        }
      }

      function onSuccess() {
        resolve(request.result);
      }

      function onError() {
        reject(request.error);
      }

      request.onupgradeneeded = onUpgradeNeeded;
      request.onsuccess = onSuccess;
      request.onerror = onError;
    });
  }

  async function readHomeCache() {
    const database = await openCacheDatabase();
    try {
      const transaction = database.transaction(storeName, "readonly");
      const entry = await requestResult(transaction.objectStore(storeName).get(homeCacheKey));
      return globalThis.YouTubeLeanHomeCacheCore.normalizeHomeCache(entry);
    } finally {
      database.close();
    }
  }

  async function writeHomeCache(items) {
    const database = await openCacheDatabase();
    try {
      const transaction = database.transaction(storeName, "readwrite");
      await requestResult(transaction.objectStore(storeName).put({ key: homeCacheKey, items, savedAt: Date.now() }));
    } finally {
      database.close();
    }
  }

  globalThis.YouTubeLeanHomeCache = Object.freeze({
    readHomeCache,
    writeHomeCache
  });
})();
