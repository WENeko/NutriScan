export const AI_ACCESS_DENIED = "L'accès à l'IA de l'application n'est pas activé pour ce compte.";

/** Current approval, read on every request so a withdrawal applies immediately. */
// deno-lint-ignore no-explicit-any
export async function hasAppAiAccess(client: { from: (table: string) => any }, userId: string): Promise<boolean> {
  const { data, error } = await client.from("profiles").select("lovable_ai_enabled").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Vérification de l'accès IA indisponible");
  return data?.lovable_ai_enabled === true;
}
