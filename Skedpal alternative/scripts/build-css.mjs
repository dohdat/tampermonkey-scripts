import { spawnSync } from "node:child_process";

const command = process.execPath;
const args = [
  "node_modules/tailwindcss/lib/cli.js",
  "-i",
  "styles/tailwind.input.css",
  "-o",
  "styles/tailwind.css",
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

process.exit(result.status ?? 1);
