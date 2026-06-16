function getIdentityApi() {
  return globalThis.chrome?.identity || null;
}

function getRuntimeApi() {
  return globalThis.chrome?.runtime || null;
}

function getExtensionId() {
  return getRuntimeApi()?.id || "this extension";
}

function getIdentityLastError(identity) {
  return getRuntimeApi()?.lastError?.message || identity?.lastError?.message || "";
}

function buildMissingTokenMessage(interactive) {
  if (!interactive) {
    return "No cached Google OAuth token. Click Sign in to connect Google Calendar.";
  }
  return `Google sign-in did not return an OAuth token. Verify the Google Cloud OAuth client allows extension ID ${getExtensionId()}.`;
}

export function getAuthToken(interactive = true) {
  return new Promise((resolve, reject) => {
    const identity = getIdentityApi();
    if (!identity?.getAuthToken) {
      reject(new Error("chrome.identity API not available"));
      return;
    }
    identity.getAuthToken({ interactive }, (token) => {
      const lastErrorMessage = getIdentityLastError(identity);
      if (lastErrorMessage) {
        reject(new Error(lastErrorMessage));
        return;
      }
      if (!token) {
        reject(new Error(buildMissingTokenMessage(interactive)));
        return;
      }
      resolve(token);
    });
  });
}

function getProfileUserInfo() {
  return new Promise((resolve) => {
    const identity = getIdentityApi();
    if (!identity?.getProfileUserInfo) {
      resolve({ email: "", id: "" });
      return;
    }
    identity.getProfileUserInfo({ accountStatus: "ANY" }, (info = {}) => {
      resolve({
        email: info.email || "",
        id: info.id || ""
      });
    });
  });
}

export async function getAuthStatus() {
  try {
    await getAuthToken(false);
    return {
      signedIn: true,
      profile: await getProfileUserInfo()
    };
  } catch (error) {
    return {
      signedIn: false,
      profile: { email: "", id: "" },
      error: error?.message || "Not signed in"
    };
  }
}

export async function connectGoogleCalendarAuth() {
  await getAuthToken(true);
  return {
    signedIn: true,
    profile: await getProfileUserInfo()
  };
}

export function removeCachedToken(token) {
  const identity = getIdentityApi();
  if (!identity?.removeCachedAuthToken || !token) {return;}
  identity.removeCachedAuthToken({ token }, () => {});
}

export async function clearCachedAuthTokens() {
  const identity = getIdentityApi();
  if (!identity) {return false;}
  if (typeof identity.clearAllCachedAuthTokens === "function") {
    await new Promise((resolve) => identity.clearAllCachedAuthTokens(() => resolve()));
    return true;
  }
  try {
    const token = await getAuthToken(false);
    removeCachedToken(token);
    return true;
  } catch (error) {
    return false;
  }
}
