import assert from "node:assert/strict";
import test from "node:test";

import { apiManagedInterviewIds, recordInterviewDeletions, type InterviewDeletionClient } from "../src/lib/interview-deletion";

function fakeClient(managed: string[], failure: string | null = null) {
  const calls: unknown[] = [];
  const client: InterviewDeletionClient = {
    from(table) {
      return {
        select(columns) {
          return {
            like(column, pattern) {
              return {
                async in(inColumn, values) {
                  calls.push({ table, columns, column, pattern, inColumn, values });
                  return { data: failure ? null : values.filter((id) => managed.includes(id)).map((id) => ({ id })), error: failure ? { message: failure } : null };
                },
              };
            },
          };
        },
        async insert(rows) {
          calls.push({ table, rows });
          return { error: failure ? { message: failure } : null };
        },
      };
    },
  };
  return { client, calls };
}

test("interviews another app created through the API are found by their recorded creation", async () => {
  const { client, calls } = fakeClient(["ramp-1"]);
  assert.deepEqual(await apiManagedInterviewIds(["ramp-1", "local-1"], client), ["ramp-1"]);
  assert.deepEqual(calls, [{ table: "api_idempotency", columns: "id:response->>id", column: "scope", pattern: "interviews:%", inColumn: "response->>id", values: ["ramp-1", "local-1"] }]);
});

test("a failed check refuses rather than allowing the delete", async () => {
  await assert.rejects(apiManagedInterviewIds(["x"], fakeClient([], "down").client), /Failed to check API-managed interviews: down/);
});

test("each deleted interview leaves an audit record", async () => {
  const { client, calls } = fakeClient([]);
  await recordInterviewDeletions("user-1", [{ id: "i1", title: "Accountant" }], client);
  assert.deepEqual(calls, [{ table: "audit_logs", rows: [{ userId: "user-1", action: "interview.deleted", resourceType: "interview", resourceId: "i1", metadata: { title: "Accountant" } }] }]);
  await assert.rejects(recordInterviewDeletions("user-1", [{ id: "i1", title: "A" }], fakeClient([], "down").client), /Failed to record interview deletion: down/);
});
