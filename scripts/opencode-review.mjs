/**
 * Lets OpenCode review the change that .review/ holds and writes the result as JSON to the file given. It can only read
 * files of this folder: no commands, no edits, no network, and settings that the pull request brings along don't count.
 *
 *   node scripts/opencode-review.mjs prompt.md result.json
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const [promptFile, resultFile] = process.argv.slice(2);
const config = {
  share: "disabled",
  autoupdate: false,
  permission: { "*": "deny", read: "allow", grep: "allow", glob: "allow", external_directory: "deny" },
  ...JSON.parse(process.env.REVIEW_CONFIG || "{}"),
};
const FORMAT = `
Your last message must be only this JSON object, without a code block or other text:
{"complete": true, "summary": "...", "findings": [{"severity": "blocking" or "minor", "file": "path", "line": 1, "problem": "..."}]}
`;
const run = spawnSync("opencode", ["run", "--pure", "--format", "json", "--model", process.env.MODEL, "--variant", "high", "--title", "Review"], {
  input: readFileSync(promptFile, "utf8") + FORMAT,
  encoding: "utf8",
  maxBuffer: 1 << 30,
  timeout: 20 * 60000,
  stdio: ["pipe", "pipe", "inherit"],
  env: { ...process.env, OPENCODE_CONFIG_CONTENT: JSON.stringify(config), OPENCODE_DISABLE_PROJECT_CONFIG: "1", OPENCODE_DISABLE_CLAUDE_CODE: "1" },
});

const events = (run.stdout ?? "").split("\n").flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
for (const e of events) if (e.type === "error") console.log(`::warning::OpenCode: ${JSON.stringify(e.error).slice(0, 500)}`);
const answer = events.filter((e) => e.type === "text").map((e) => e.part.text).at(-1) ?? "";
let result;
try {
  result = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1));
} catch {
  console.log(`::warning::OpenCode (exit ${run.status}) gave no result:\n${answer.slice(0, 2000)}`);
  process.exit(0); // post-review.sh reports the missing result
}
// Its word that it read everything isn't enough: every part must have been opened
const read = events.filter((e) => e.type === "tool_use" && e.part.tool === "read" && e.part.state.status === "completed").map((e) => e.part.state.input.filePath);
const unread = readdirSync(".review/diff").filter((part) => !read.some((path) => path.endsWith(`.review/diff/${part}`)));
if (unread.length) {
  result.complete = false;
  result.summary = `${result.summary}\n\nAçılmayan parçalar: ${unread.join(", ")}`;
}
writeFileSync(resultFile, JSON.stringify(result));
