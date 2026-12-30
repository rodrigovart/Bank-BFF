import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const mergedPull = {
  base: { ref: "master" },
  merged_at: "2026-01-01T00:00:00Z",
  merge_commit_sha: "commit-do-merge",
  head: { sha: "commit-do-pr" },
};

function verdict(id: number, conclusion: string | null, app = "github-actions") {
  return { id, status: conclusion ? "completed" : "in_progress", conclusion, app: { slug: app } };
}

/** Roda o script com um `gh` de mentira, que responde com estes PRs e estes checks. */
function checkAudit(pulls: unknown[], checkRuns: unknown[]) {
  const folder = mkdtempSync(join(tmpdir(), "auditoria-"));
  try {
    writeFileSync(join(folder, "pulls"), JSON.stringify(pulls));
    writeFileSync(join(folder, "checks"), JSON.stringify({ check_runs: checkRuns }));
    const answers = `case "$*" in
  *commit-do-merge/pulls*) cat "${folder}/pulls" ;;
  *commit-do-pr/check-runs*"check_name=Auditoria / Veredito"*) cat "${folder}/checks" ;;
  *) exit 1 ;;
esac`;
    writeFileSync(join(folder, "gh"), `#!/bin/bash\n${answers}\n`, { mode: 0o755 });
    return spawnSync(".github/scripts/check-audit.sh", {
      encoding: "utf8",
      env: {
        PATH: `${folder}:${process.env.PATH}`,
        GITHUB_REPOSITORY: "dono/projeto",
        GITHUB_SHA: "commit-do-merge",
      },
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("a versão é gerada quando a auditoria do commit do PR passou", () => {
  assert.equal(checkAudit([mergedPull], [verdict(1, "success")]).status, 0);
  assert.equal(checkAudit([mergedPull], [verdict(2, "success"), verdict(1, "failure")]).status, 0);
});

test("sem veredito verde, a versão não é gerada", () => {
  const cases = [
    { runs: [], reason: "não rodou" },
    { runs: [verdict(1, null)], reason: "em andamento" },
    { runs: [verdict(1, "failure")], reason: "failure" },
    { runs: [verdict(1, "skipped")], reason: "skipped" },
    { runs: [verdict(1, "success"), verdict(2, "failure")], reason: "failure" },
    { runs: [verdict(1, "success", "outro-app")], reason: "não rodou" },
  ];
  for (const { runs, reason } of cases) {
    const result = checkAudit([mergedPull], runs);
    assert.equal(result.status, 1, reason);
    assert.match(result.stdout, new RegExp(`\\(${reason}\\)`));
  }
});

test("commit que não veio de um PR para a master não vira versão", () => {
  const passed = [verdict(1, "success")];
  assert.equal(checkAudit([], passed).status, 1);
  assert.equal(checkAudit([{ ...mergedPull, base: { ref: "develop" } }], passed).status, 1);
  assert.equal(checkAudit([{ ...mergedPull, merged_at: null }], passed).status, 1);
  assert.equal(checkAudit([{ ...mergedPull, merge_commit_sha: "outro" }], passed).status, 1);
});
