import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { THEME_OPTIONS, themeVars } from "../src/ui/theme.js";

const command = process.execPath;
const output = "styles/tailwind.css";
const args = [
  "node_modules/tailwindcss/lib/cli.js",
  "-i",
  "styles/tailwind.input.css",
  "-o",
  output,
  "--content",
  "pages/index.html,pages/partials/app-shell.html,pages/partials/modals.html,src/ui/**/*.js",
  "--minify"
];

const result = spawnSync(command, args, {
  env: {
    ...process.env,
    BROWSERSLIST_IGNORE_OLD_DATA: "1"
  },
  stdio: "inherit"
});

if (result.status === 0) {
  const root = '[data-test-skedpal="workspace-root"]';
  const bootstrapStyles = [
    `${root}{--skedpal-bootstrap-page:${themeVars["--color-slate-950"]};--skedpal-bootstrap-panel:${themeVars["--color-slate-900"]};--skedpal-bootstrap-glow-rgb:${themeVars["--color-white-rgb"]};--skedpal-bootstrap-tint-rgb:${themeVars["--color-red-400-rgb"]}}`,
    ...THEME_OPTIONS.map(({ id, vars }) => {
      const page = vars["--color-slate-950"] ?? themeVars["--color-slate-950"];
      const panel = vars["--color-slate-900"] ?? themeVars["--color-slate-900"];
      return `${root}[data-theme-id="${id}"]{--skedpal-bootstrap-page:${page};--skedpal-bootstrap-panel:${panel}}`;
    })
  ];
  appendFileSync(output, `\n${bootstrapStyles.join("\n")}\n`);
}

process.exit(result.status ?? 1);
