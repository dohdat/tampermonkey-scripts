import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "mocha";
import {
  DEFAULT_CODEX_NODE_PATH,
  buildCompileArgs,
  buildLauncherConfig,
  findCscPath,
  getCscCandidates,
  shouldCompileLauncher
} from "../native/native-host-launcher.mjs";

describe("native host launcher helpers", () => {
  it("writes node and script settings", () => {
    const config = buildLauncherConfig("C:\\tools\\node.exe", "D:\\repo\\native\\skedpal-codex-host.mjs");

    assert.equal(config, "node=C:\\tools\\node.exe\nscript=D:\\repo\\native\\skedpal-codex-host.mjs\n");
  });

  it("falls back to the default Codex node path", () => {
    const config = buildLauncherConfig("", "D:\\repo\\native\\skedpal-codex-host.mjs");

    assert.equal(config, `node=${DEFAULT_CODEX_NODE_PATH}\nscript=D:\\repo\\native\\skedpal-codex-host.mjs\n`);
  });

  it("prefers CSC_PATH before framework paths", () => {
    const candidates = getCscCandidates({
      CSC_PATH: "C:\\custom\\csc.exe",
      WINDIR: "C:\\Win"
    });

    assert.equal(candidates[0], "C:\\custom\\csc.exe");
    assert.equal(candidates[1], path.join("C:\\Win", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"));
  });

  it("returns the first available compiler", () => {
    const available = "C:\\Win\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe";
    const cscPath = findCscPath({
      candidates: ["C:\\missing\\csc.exe", available],
      fsModule: {
        existsSync(candidate) {
          return candidate === available;
        }
      }
    });

    assert.equal(cscPath, available);
  });

  it("recompiles when launcher is missing or stale", () => {
    const sourcePath = "source.cs";
    const launcherPath = "launcher.exe";
    const missingLauncherFs = {
      existsSync() {
        return false;
      }
    };
    const staleLauncherFs = {
      existsSync() {
        return true;
      },
      statSync(candidate) {
        return { mtimeMs: candidate === sourcePath ? 2 : 1 };
      }
    };

    assert.equal(shouldCompileLauncher(sourcePath, launcherPath, missingLauncherFs), true);
    assert.equal(shouldCompileLauncher(sourcePath, launcherPath, staleLauncherFs), true);
  });

  it("compiles the launcher as a windowless executable", () => {
    const args = buildCompileArgs("source.cs", "launcher.exe");

    assert.deepEqual(args, ["/nologo", "/target:winexe", "/out:launcher.exe", "source.cs"]);
  });
});
