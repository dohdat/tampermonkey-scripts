const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const context = vm.createContext({ globalThis: {} });
vm.runInContext(fs.readFileSync("src/core/youtube-search-core.js", "utf8"), context, { filename: "src/core/youtube-search-core.js" });

const html = `<script>ytcfg.set({"INNERTUBE_API_KEY":"test-key","INNERTUBE_CLIENT_VERSION":"2.test","VISITOR_DATA":"visitor-id"});var ytInitialData = {"contents":{"videoRenderer":{"videoId":"abc123","title":{"runs":[{"text":"Lean result"}]},"ownerText":{"runs":[{"text":"Lean Channel"}]},"viewCountText":{"simpleText":"12K views"},"publishedTimeText":{"simpleText":"2 days ago"},"thumbnail":{"thumbnails":[{"url":"https://i.ytimg.com/vi/abc123/default.jpg"},{"url":"https://i.ytimg.com/vi/abc123/maxresdefault.jpg"}]}},"continuationItemRenderer":{"continuationEndpoint":{"continuationCommand":{"token":"next-page"}}}}};</script>`;
const results = context.globalThis.YouTubeLeanSearchResultsCore.extractSearchResults(html);
assert.deepEqual(JSON.parse(JSON.stringify(results)), [{ channelName: "Lean Channel", publishedText: "2 days ago", thumbnailUrl: "https://i.ytimg.com/vi/abc123/maxresdefault.jpg", title: "Lean result", videoId: "abc123", viewsText: "12K views" }]);
assert.deepEqual(JSON.parse(JSON.stringify(context.globalThis.YouTubeLeanSearchResultsCore.extractSearchResults("<html></html>"))), []);
assert.deepEqual(JSON.parse(JSON.stringify(context.globalThis.YouTubeLeanSearchResultsCore.extractInitialSearchPage(html).config)), { apiKey: "test-key", clientVersion: "2.test", visitorData: "visitor-id" });
assert.equal(context.globalThis.YouTubeLeanSearchResultsCore.extractInitialSearchPage(html).continuation, "next-page");
assert.equal(context.globalThis.YouTubeLeanSearchResultsCore.extractContinuationPage({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: "final-page" } } } }).continuation, "final-page");
assert.equal(context.globalThis.YouTubeLeanSearchResultsCore.extractHomeVideos(html).length, 1);
const lockupData = {
  contents: {
    lockupViewModel: {
      contentId: "home123",
      contentType: "LOCKUP_CONTENT_TYPE_VIDEO",
      contentImage: { thumbnailViewModel: { image: { sources: [{ url: "https://i.ytimg.com/vi/home123/hqdefault.jpg" }] } } },
      metadata: {
        lockupMetadataViewModel: {
          title: { content: "Personalized Home Video" },
          metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: "Home Channel" } }, { text: { content: "10K views" } }, { text: { content: "3 days ago" } }] }] } }
        }
      }
    }
  }
};
const lockupHtml = `<script>var ytInitialData = ${JSON.stringify(lockupData)};</script>`;
assert.deepEqual(JSON.parse(JSON.stringify(context.globalThis.YouTubeLeanSearchResultsCore.extractHomeVideos(lockupHtml))), [{ channelName: "Home Channel", publishedText: "3 days ago", thumbnailUrl: "https://i.ytimg.com/vi/home123/hqdefault.jpg", title: "Personalized Home Video", videoId: "home123", viewsText: "10K views" }]);

const membersOnlyData = {
  contents: {
    videoRenderer: {
      badges: [{ metadataBadgeRenderer: { label: "Members only" } }],
      title: { runs: [{ text: "Members-only video" }] },
      videoId: "members123"
    }
  }
};
const membersOnlyHtml = `<script>var ytInitialData = ${JSON.stringify(membersOnlyData)};</script>`;
assert.deepEqual(JSON.parse(JSON.stringify(context.globalThis.YouTubeLeanSearchResultsCore.extractHomeVideos(membersOnlyHtml))), []);

console.log("youtube-search-core tests passed");
