/**
 * The R3 pilot switch. Off unless the deployment sets it, so merging the code
 * changes nothing until the owner turns it on. Read on each call, never cached,
 * so turning it off takes effect without a redeploy of the code that reads it.
 */
export function memberActionsEnabled(): boolean {
  return process.env.HKWTIA_MEMBER_ACTIONS_ENABLED === "true";
}
