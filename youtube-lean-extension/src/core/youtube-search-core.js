(function () {
  "use strict";

  function simpleText(value) {
    if (!value) {
      return "";
    }
    if (typeof value.simpleText === "string") {
      return value.simpleText;
    }
    if (typeof value.content === "string") {
      return value.content;
    }
    return Array.isArray(value.runs) ? value.runs.map((run) => run.text || "").join("") : "";
  }

  function firstImageUrl(value) {
    if (!value || typeof value !== "object") {
      return "";
    }
    if (typeof value.url === "string" && value.url.includes("ytimg.com")) {
      return value.url;
    }
    for (const child of Object.values(value)) {
      const imageUrl = firstImageUrl(child);
      if (imageUrl) {
        return imageUrl;
      }
    }
    return "";
  }

  function collectNestedText(value, texts) {
    if (!value || typeof value !== "object") {
      return;
    }
    const text = simpleText(value);
    if (text) {
      texts.push(text);
    }
    for (const child of Object.values(value)) {
      collectNestedText(child, texts);
    }
  }

  function isMembersOnly(value) {
    const text = [];
    collectNestedText(value, text);
    const serialized = JSON.stringify(value);
    return text.some((item) => /\bmembers?[-\s]+only\b/i.test(item)) || /\bmembers?[-\s]+only\b/i.test(serialized) || serialized.includes("MEMBERS_ONLY");
  }

  function addResult(renderer, results, seenVideoIds, excludeMembersOnly) {
    if (!renderer.videoId || seenVideoIds.has(renderer.videoId)) {
      return;
    }
    if (excludeMembersOnly && isMembersOnly(renderer)) {
      return;
    }
    seenVideoIds.add(renderer.videoId);
    results.push({
      channelName: simpleText(renderer.ownerText || renderer.longBylineText),
      publishedText: simpleText(renderer.publishedTimeText),
      thumbnailUrl: Array.isArray(renderer.thumbnail && renderer.thumbnail.thumbnails) ? renderer.thumbnail.thumbnails.at(-1).url : "",
      title: simpleText(renderer.title),
      videoId: renderer.videoId,
      viewsText: simpleText(renderer.viewCountText)
    });
  }

  function addLockupResult(lockup, results, seenVideoIds, excludeMembersOnly) {
    if (lockup.contentType !== "LOCKUP_CONTENT_TYPE_VIDEO" || !lockup.contentId || seenVideoIds.has(lockup.contentId)) {
      return;
    }
    if (excludeMembersOnly && isMembersOnly(lockup)) {
      return;
    }
    const metadata = lockup.metadata && lockup.metadata.lockupMetadataViewModel;
    const rows = metadata && metadata.metadata && metadata.metadata.contentMetadataViewModel && metadata.metadata.contentMetadataViewModel.metadataRows;
    const parts = Array.isArray(rows) ? rows.flatMap((row) => row.metadataParts || []).map((part) => simpleText(part.text)).filter(Boolean) : [];
    const metadataTexts = [];
    collectNestedText(metadata && metadata.metadata, metadataTexts);
    const allMetadata = [...new Set([...parts, ...metadataTexts])];
    const title = simpleText(metadata && metadata.title);
    if (!title) {
      return;
    }
    seenVideoIds.add(lockup.contentId);
    results.push({
      channelName: parts[0] || allMetadata[0] || "",
      publishedText: allMetadata.find((part) => /(?:minute|hour|day|week|month|year)s? ago/i.test(part)) || "",
      thumbnailUrl: firstImageUrl(lockup.contentImage),
      title,
      videoId: lockup.contentId,
      viewsText: allMetadata.find((part) => /views?/i.test(part)) || ""
    });
  }

  function parseInitialData(html) {
    const marker = "var ytInitialData = ";
    const markerIndex = html.indexOf(marker);
    if (markerIndex === -1) {
      return null;
    }

    const start = html.indexOf("{", markerIndex + marker.length);
    let depth = 0;
    let escaped = false;
    let inString = false;
    for (let index = start; index < html.length; index += 1) {
      const character = html[index];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (character === "\\") {
          escaped = true;
        } else if (character === "\"") {
          inString = false;
        }
        continue;
      }
      if (character === "\"") {
        inString = true;
      } else if (character === "{") {
        depth += 1;
      } else if (character === "}") {
        depth -= 1;
        if (depth === 0) {
          return JSON.parse(html.slice(start, index + 1));
        }
      }
    }
    return null;
  }

  function collectVideoRenderers(value, results, seenVideoIds, excludeMembersOnly) {
    if (!value || typeof value !== "object") {
      return;
    }
    if (value.videoRenderer) {
      addResult(value.videoRenderer, results, seenVideoIds, excludeMembersOnly);
      return;
    }
    if (value.gridVideoRenderer) {
      addResult(value.gridVideoRenderer, results, seenVideoIds, excludeMembersOnly);
      return;
    }
    if (value.compactVideoRenderer) {
      addResult(value.compactVideoRenderer, results, seenVideoIds, excludeMembersOnly);
      return;
    }
    if (value.lockupViewModel) {
      addLockupResult(value.lockupViewModel, results, seenVideoIds, excludeMembersOnly);
      return;
    }
    for (const child of Object.values(value)) {
      collectVideoRenderers(child, results, seenVideoIds, excludeMembersOnly);
    }
  }

  function collectResults(value, excludeMembersOnly) {
    const results = [];
    collectVideoRenderers(value, results, new Set(), excludeMembersOnly);
    return results.filter((result) => result.title && result.videoId).slice(0, 30);
  }

  function findContinuation(value) {
    if (!value || typeof value !== "object") {
      return "";
    }
    const token = value.continuationItemRenderer && value.continuationItemRenderer.continuationEndpoint && value.continuationItemRenderer.continuationEndpoint.continuationCommand && value.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
    if (typeof token === "string") {
      return token;
    }
    for (const child of Object.values(value)) {
      const continuation = findContinuation(child);
      if (continuation) {
        return continuation;
      }
    }
    return "";
  }

  function extractClientConfig(html) {
    const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
    const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
    if (!apiKey || !clientVersion) {
      return null;
    }
    const visitorData = html.match(/"VISITOR_DATA":"([^"]+)"/) || html.match(/"visitorData":"([^"]+)"/);
    return { apiKey: apiKey[1], clientVersion: clientVersion[1], visitorData: visitorData ? visitorData[1] : "" };
  }

  function extractInitialSearchPage(html) {
    const initialData = parseInitialData(html);
    if (!initialData) {
      return { config: null, continuation: "", results: [] };
    }
    return {
      config: extractClientConfig(html),
      continuation: findContinuation(initialData),
      results: collectResults(initialData)
    };
  }

  function extractContinuationPage(response) {
    return {
      continuation: findContinuation(response),
      results: collectResults(response)
    };
  }

  function extractSearchResults(html) {
    const initialData = parseInitialData(html);
    return initialData ? collectResults(initialData) : [];
  }

  function extractHomeVideos(html) {
    const initialData = parseInitialData(html);
    return initialData ? collectResults(initialData, true).slice(0, 12) : [];
  }

  globalThis.YouTubeLeanSearchResultsCore = Object.freeze({
    extractSearchResults,
    extractHomeVideos,
    extractInitialSearchPage,
    extractContinuationPage,
    parseInitialData
  });
})();
