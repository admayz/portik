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
const FORMAT = `Your last message must be only this JSON object, without a code block or other text:
{"complete": true, "summary": "...", "findings": [{"severity": "blocking" or "minor", "file": "path", "line": 1, "problem": "..."}]}
`;
const env = { ...process.env, OPENCODE_CONFIG_CONTENT: JSON.stringify(config), OPENCODE_DISABLE_PROJECT_CONFIG: "1", OPENCODE_DISABLE_CLAUDE_CODE: "1" };
const events = [];

/** One message to OpenCode; the result in its answer, if there is one. */
function ask(input, variant, session) {
  const args = ["run", "--pure", "--format", "json", "--model", process.env.MODEL, "--variant", variant, "--thinking", ...(session ? ["--session", session] : ["--title", "Review"])];
  const run = spawnSync("opencode", args, { input, env, encoding: "utf8", maxBuffer: 1 << 30, timeout: 12 * 60000, stdio: ["pipe", "pipe", "inherit"] });
  const answer = (run.stdout ?? "").split("\n").flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
  events.push(...answer);
  for (const text of answer.filter((e) => e.type === "text").map((e) => e.part.text).reverse()) {
    try {
      const result = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
      if (Array.isArray(result.findings) && result.findings.every((f) => typeof f?.problem === "string") && typeof result.summary === "string" && typeof result.complete === "boolean") return result;
    } catch { /* not the result */ }
  }
  const thought = answer.filter((e) => e.type === "reasoning").at(-1)?.part.text ?? "";
  const steps = answer.map((e) => (e.type === "error" ? JSON.stringify(e.error) : e.type === "step_finish" ? `step_finish(${e.part.reason}, ${JSON.stringify(e.part.tokens)})` : e.type));
  console.log(`::warning::OpenCode gave no result (exit ${run.status}): ${steps.join(" ").slice(-1500)}\n`);
  console.log(`Its last thought: ${JSON.stringify(thought.slice(-1500))}`);
}

let result = ask(`${readFileSync(promptFile, "utf8")}\n${FORMAT}`, "high");
// A model now and then stops in the middle of its work, or forgets the form of the answer
const session = events.find((e) => e.sessionID)?.sessionID;
for (let again = 0; again < 2 && !result && session; again++) result = ask(`Your last message was empty. Read what you have not read yet, then write the result as your visible answer, not only in your thoughts. ${FORMAT}`, "low", session);
if (!result) process.exit(0); // post-review.sh reports the missing result

// Its word that it read everything isn't enough: every part must have been opened
const read = events.filter((e) => e.type === "tool_use" && e.part.tool === "read" && e.part.state.status === "completed").map((e) => e.part.state.input.filePath);
const unread = readdirSync(".review/diff").filter((part) => !read.some((path) => path.endsWith(`.review/diff/${part}`)));
if (unread.length) {
  result.complete = false;
  result.summary = `${result.summary}\n\nAçılmayan parçalar: ${unread.join(", ")}`;
}
writeFileSync(resultFile, JSON.stringify(result));
