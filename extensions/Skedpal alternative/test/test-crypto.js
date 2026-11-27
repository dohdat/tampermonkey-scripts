const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");

export function setTestCrypto(cryptoValue) {
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    writable: true,
    value: cryptoValue
  });
  return cryptoValue;
}

export function restoreTestCrypto() {
  if (originalCryptoDescriptor) {
    Object.defineProperty(globalThis, "crypto", originalCryptoDescriptor);
    return;
  }
  delete globalThis.crypto;
}

export function createSequentialCrypto(prefix = "uuid") {
  let counter = 0;
  return {
    randomUUID: () => {
      counter += 1;
      return `${prefix}-${counter}`;
    }
  };
}
