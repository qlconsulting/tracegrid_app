import "server-only";
import { readHeadRow, appendCommitRow, readCompletionRows } from "./teable-io";
import { parseCommit } from "./journal-format";
import type { Journal } from "./persistence-types";
export const teableJournal: Journal = {
  async head() { return parseCommit(await readHeadRow()); },
  async append(commit, operation, entityKey = "") { await appendCommitRow(commit.version, operation, JSON.stringify(commit), entityKey); },
  async completions(invocationId) { return (await readCompletionRows(invocationId)).map(parseCommit).flatMap(commit => commit.completion ? [commit.completion] : []); },
};
