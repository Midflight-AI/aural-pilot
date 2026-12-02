type QueryResult<T> = { data: T[] | null; error: { message: string } | null };

export type InterviewDeletionClient = {
  from: (table: string) => {
    select: (columns: string) => {
      like: (column: string, pattern: string) => {
        in: (column: string, values: string[]) => PromiseLike<QueryResult<{ id: string }>>;
      };
    };
    insert: (rows: Record<string, unknown>[]) => PromiseLike<{ error: { message: string } | null }>;
  };
};

async function adminClient(client?: InterviewDeletionClient): Promise<InterviewDeletionClient> {
  return client ?? ((await import("@/lib/supabase/admin")).supabaseAdmin as unknown as InterviewDeletionClient);
}

/**
 * Interviews another app created through the API. That app keeps their ids and sends candidates to
 * them, so deleting one here breaks it silently; it archives them through the API instead.
 */
export async function apiManagedInterviewIds(ids: string[], client?: InterviewDeletionClient) {
  const { data, error } = await (await adminClient(client))
    .from("api_idempotency")
    .select("id:response->>id")
    .like("scope", "interviews:%")
    .in("response->>id", ids);
  if (error) throw new Error(`Failed to check API-managed interviews: ${error.message}`);
  return (data ?? []).map((row) => row.id);
}

export async function recordInterviewDeletions(
  userId: string,
  interviews: { id: string; title: string }[],
  client?: InterviewDeletionClient,
) {
  const { error } = await (await adminClient(client)).from("audit_logs").insert(
    interviews.map((interview) => ({
      userId,
      action: "interview.deleted",
      resourceType: "interview",
      resourceId: interview.id,
      metadata: { title: interview.title },
    })),
  );
  if (error) throw new Error(`Failed to record interview deletion: ${error.message}`);
}
