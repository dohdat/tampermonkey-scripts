const test = require("node:test");
const assert = require("node:assert/strict");

const GitLabAutoReviewers = require("./code-review.js");

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.textContent = "";
    this.attributes = {};
    this.className = "";
    this.listeners = {};
    this.classList = {
      add: (...names) => {
        const classes = new Set(this.className.split(/\s+/u).filter(Boolean));
        names.forEach((name) => classes.add(name));
        this.className = [...classes].join(" ");
      },
      remove: (...names) => {
        const classes = new Set(this.className.split(/\s+/u).filter(Boolean));
        names.forEach((name) => classes.delete(name));
        this.className = [...classes].join(" ");
      },
      contains: (name) => this.className.split(/\s+/u).includes(name),
      toggle: (name) => {
        const hasClass = this.classList.contains(name);
        if (hasClass) this.classList.remove(name);
        else this.classList.add(name);
        return !hasClass;
      },
    };
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, referenceChild) {
    child.parentElement = this;
    const index = referenceChild ? this.children.indexOf(referenceChild) : -1;
    if (index === -1) this.children.push(child);
    else this.children.splice(index, 0, child);
    return child;
  }

  insertAdjacentElement(_position, child) {
    return this.parentElement.appendChild(child);
  }

  addEventListener(name, listener) {
    this.listeners[name] = listener;
  }

  removeEventListener(name) {
    delete this.listeners[name];
  }

  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector, matches = []) {
    this.children.forEach((child) => {
      if (matchesSelector(child, selector)) {
        matches.push(child);
      }
      child.querySelectorAll?.(selector, matches);
    });
    return matches;
  }
}

function matchesSelector(element, selector) {
  const roleMatch = selector.match(/^\[data-auto-reviewers-role="([^"]+)"\]$/);
  if (roleMatch) return element.dataset.autoReviewersRole === roleMatch[1];

  const testIdMatch = selector.match(/^\[data-testid="([^"]+)"\]$/);
  if (testIdMatch) return element.dataset.testid === testIdMatch[1];

  if (selector.startsWith(".")) {
    return element.classList.contains(selector.slice(1));
  }

  return false;
}

test("buildCodexLaunchUrl includes cwd, title, and prompt for the launcher protocol", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    prompt,
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.protocol, "codex-review:");
  assert.equal(parsedUrl.searchParams.get("cwd"), "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(
    parsedUrl.searchParams.get("title"),
    "codex-review | Fix reviewer flow",
  );
  assert.equal(parsedUrl.searchParams.get("prompt"), prompt);
  assert.equal(parsedUrl.searchParams.get("remote"), null);
});

test("buildCodexLaunchUrl requests the remote launcher when remote is set", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "ddo");
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    prompt,
    { remote: true },
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.searchParams.get("remote"), "1");
});

test("buildCodexLaunchUrl includes the GitLab repository URL and matching local checkout", () => {
  const originalWindow = global.window;
  global.window = {
    location: {
      origin: "https://cd.splunkdev.com",
    },
  };

  try {
    const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
      "feature/OLLY-123",
      "Review Olly",
      "Review this branch",
      { gitLabProjectPath: "observability/shared/olly" },
    );
    const parsedUrl = new URL(launchUrl);

    assert.equal(
      parsedUrl.searchParams.get("repository"),
      "https://cd.splunkdev.com/observability/shared/olly.git",
    );
    assert.equal(parsedUrl.searchParams.get("cwd"), "C:\\Users\\datd\\Repos\\olly");
  } finally {
    global.window = originalWindow;
  }
});

test("buildCodexLaunchUrl omits a copied remote prompt from the protocol URL", () => {
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    "A review prompt that is already on the clipboard",
    { remote: true, omitPrompt: true },
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.searchParams.get("remote"), "1");
  assert.equal(parsedUrl.searchParams.get("prompt"), null);
});

test("buildReviewPrompt uses the merge request target branch for the diff base", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt(
    "ITSI-45375",
    "author",
    "release/5.0.x",
  );

  assert.match(
    prompt,
    /git diff --minimal origin\/release\/5\.0\.x\.\.\.origin\/ITSI-45375/u,
  );
  assert.doesNotMatch(prompt, /origin\/develop\.\.\.origin\/ITSI-45375/u);
});

test("buildReviewPrompt falls back to develop when the target branch is unavailable", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");

  assert.match(
    prompt,
    /git diff --minimal origin\/develop\.\.\.origin\/feature\/ITSI-44173/u,
  );
});

test("getReviewContext reads source and target branches from the merge request header", () => {
  const originalDocument = global.document;
  const sourceBranch = new FakeElement("a");
  const targetBranch = new FakeElement("a");
  const authorLink = new FakeElement("a");

  sourceBranch.textContent = " ITSI-45375 ";
  targetBranch.textContent = " release/5.0.x ";
  authorLink.setAttribute("data-username", "jessechung");

  global.document = {
    title: "ITSI-45375: Preserve mappings - Merge requests - GitLab",
    querySelector: (selector) => {
      if (selector === "a.ref-container") return sourceBranch;
      if (selector === ".author-link[data-username]") return authorLink;
      return null;
    },
    querySelectorAll: (selector) => (
      selector === "a.ref-container" ? [sourceBranch, targetBranch] : []
    ),
  };

  try {
    const context = GitLabAutoReviewers.getReviewContext();

    assert.equal(context.author, "jessechung");
    assert.equal(context.branchName, "ITSI-45375");
    assert.equal(context.targetBranchName, "release/5.0.x");
    assert.equal(context.mergeRequestTitle, "ITSI-45375: Preserve mappings");
  } finally {
    global.document = originalDocument;
  }
});

test("buildFreshPreviewUrl bypasses cached preview responses without changing the app route", () => {
  const originalDateNow = Date.now;
  Date.now = () => 1731736800000;

  try {
    const freshUrl = new URL(GitLabAutoReviewers.buildFreshPreviewUrl(
      "https://preview-server.lab0.observability.splunkcloud.com/olly/preview/refs/changes/abc123/app/?preview_refresh=old",
    ));

    assert.equal(freshUrl.pathname, "/olly/preview/refs/changes/abc123/app/");
    assert.equal(freshUrl.searchParams.get("preview_refresh"), "1731736800000");
  } finally {
    Date.now = originalDateNow;
  }
});

test("flow button labels keep local and remote flows separate", () => {
  assert.equal(
    GitLabAutoReviewers.getPowerShellFlowButtonLabel(),
    "Open the PowerShell flow",
  );
  assert.equal(
    GitLabAutoReviewers.getPowerShellFlowButtonTitle(),
    "Open the PowerShell review flow for this merge request",
  );
  assert.equal(
    GitLabAutoReviewers.getRemoteFlowButtonLabel(),
    "Open remote flow",
  );
  assert.equal(
    GitLabAutoReviewers.getRemoteFlowButtonTitle(),
    "Open the remote PowerShell review flow for this merge request",
  );
});

test("addCustomButtons includes the reviewer action", () => {
  const originalDocument = global.document;
  const reviewerBlock = new FakeElement("div");

  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => (
      selector === ".block.reviewer" ? reviewerBlock : null
    ),
    querySelectorAll: () => [],
  };

  try {
    GitLabAutoReviewers.addCustomButtons();
  } finally {
    global.document = originalDocument;
  }

  const actions = reviewerBlock.querySelector(
    '[data-auto-reviewers-role="reviewer-group-actions"]',
  );
  const reviewerButton = actions.querySelector('[data-auto-reviewers-role="add-reviewers"]');

  assert.equal(reviewerButton.textContent, "Add reviewers");
  assert.equal(reviewerButton.dataset.variant, "frontend");
  assert.equal(reviewerButton.dataset.testSkedpal, "gitlab-add-reviewers");
  assert.ok(reviewerBlock.querySelector('[data-auto-reviewers-role="environment-group"]'));
  assert.ok(reviewerBlock.querySelector('[data-auto-reviewers-role="approval-group"]'));
});

test("syncApproveButton adds a styled proxy for GitLab's native action", () => {
  const approvalGroup = new FakeElement("div");
  const approvalActions = new FakeElement("div");
  const approveButton = new FakeElement("button");
  approveButton.dataset.testid = "approve-button";
  approvalGroup.appendChild(approvalActions);

  const originalDocument = global.document;
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => (
      selector === '[data-testid="approve-button"]' ? approveButton : null
    ),
  };

  try {
    GitLabAutoReviewers.syncApproveButton(approvalActions);
  } finally {
    global.document = originalDocument;
  }

  const approvalProxy = approvalActions.querySelector(
    '[data-auto-reviewers-role="approve"]',
  );

  assert.equal(approveButton.parentElement, undefined);
  assert.equal(approveButton.dataset.autoReviewersRole, "native-approve");
  assert.equal(approveButton.dataset.testSkedpal, "gitlab-approve-merge-request");
  assert.ok(approveButton.classList.contains("auto-reviewers-native-approve"));
  assert.equal(approvalProxy.dataset.variant, "backend");
  assert.equal(approvalProxy.dataset.testSkedpal, "gitlab-approve-merge-request-proxy");
});

test("syncApproveButton keeps a disabled Approved proxy after GitLab removes its action", () => {
  const approvalGroup = new FakeElement("div");
  const approvalActions = new FakeElement("div");
  const approvalsSection = new FakeElement("div");
  approvalsSection.textContent = "Approved by you";
  approvalGroup.appendChild(approvalActions);

  const originalDocument = global.document;
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => {
      if (selector === ".js-mr-approvals") return approvalsSection;
      return null;
    },
  };

  try {
    GitLabAutoReviewers.syncApproveButton(approvalActions);
  } finally {
    global.document = originalDocument;
  }

  const approvalProxy = approvalActions.querySelector(
    '[data-auto-reviewers-role="approve"]',
  );
  assert.equal(approvalProxy.textContent, "Approved");
  assert.equal(approvalProxy.disabled, true);
  assert.equal(approvalProxy.dataset.state, "approved");
  assert.equal(approvalProxy.getAttribute("aria-label"), "You approved this merge request");
});

test("syncDescriptionCollapse collapses only descriptions over the height threshold", () => {
  const originalDocument = global.document;
  const container = new FakeElement("div");
  const description = new FakeElement("div");
  description.dataset.testid = "description-content";
  description.scrollHeight = 600;
  container.appendChild(description);

  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => {
      if (selector === '[data-testid="description-content"]') return description;
      return container.querySelector(selector);
    },
  };

  try {
    GitLabAutoReviewers.syncDescriptionCollapse();
  } finally {
    global.document = originalDocument;
  }

  const toggle = container.querySelector('[data-auto-reviewers-role="description-toggle"]');
  assert.ok(description.classList.contains("auto-reviewers-description-collapsed"));
  assert.equal(toggle.textContent, "Show full description");
  assert.equal(toggle.dataset.state, "collapsed");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");

  description.scrollHeight = 0;
  global.document = {
    querySelector: (selector) => {
      if (selector === '[data-testid="description-content"]') return description;
      return container.querySelector(selector);
    },
  };
  try {
    GitLabAutoReviewers.syncDescriptionCollapse();
  } finally {
    global.document = originalDocument;
  }

  assert.ok(description.classList.contains("auto-reviewers-description-collapsed"));
  assert.equal(toggle.textContent, "Show full description");
});

test("syncDescriptionCollapse leaves a short description unchanged", () => {
  const originalDocument = global.document;
  const container = new FakeElement("div");
  const description = new FakeElement("div");
  description.dataset.testid = "description-content";
  description.scrollHeight = 320;
  container.appendChild(description);

  global.document = {
    querySelector: (selector) => (
      selector === '[data-testid="description-content"]' ? description : null
    ),
  };

  try {
    GitLabAutoReviewers.syncDescriptionCollapse();
  } finally {
    global.document = originalDocument;
  }

  assert.equal(description.classList.contains("auto-reviewers-description-collapsed"), false);
  assert.equal(container.children.length, 1);
});
