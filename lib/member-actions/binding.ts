import "server-only";

import {
  createMemberActionStore,
  createMemberSupportTasks,
  createOwnedSupplementReader,
} from "@/lib/db/repos/member-action-intents";
import {createSupplementRepository} from "@/lib/db/repos/application-supplements";
import {memberActionsEnabled} from "@/lib/member-actions/flag";
import {createSupplementResponseHandler, createSupportRequestHandler} from "@/lib/member-actions/handlers";
import {createMemberActionService, type MemberActionHandler} from "@/lib/member-actions/service";
import {createSupplementService} from "@/lib/membership/supplement-service";

/** Supplement replies also need the supplement write switch: the intent layer
 * is a second door to the same service, not a way around its gate. */
function supplementWritesEnabled(): boolean {
  return process.env.HKWTIA_SUPPLEMENT_WRITES_ENABLED === "true";
}

/** Production composition. Extra handlers (save_outcome) are appended by the
 * module that owns their service, so this file never imports a kind that has
 * no tested service behind it. */
export function createMemberActionBinding(extraHandlers: readonly MemberActionHandler[] = []) {
  const supplements = createSupplementService(createSupplementRepository());
  const support = createMemberSupportTasks();
  return createMemberActionService({
    store: createMemberActionStore(),
    handlers: [
      createSupplementResponseHandler({
        enabled: () => memberActionsEnabled() && supplementWritesEnabled(),
        readOwnedRequest: createOwnedSupplementReader(),
        respond: (actor, input) => supplements.respondToSupplementRequest(actor, input),
        receipt: async (actor, operationRequestId) => supplements.getOperationReceipt(actor, {operationRequestId}),
      }),
      createSupportRequestHandler({
        enabled: memberActionsEnabled,
        hasOpen: support.hasOpen,
        createOnce: support.createOnce,
        findForIntent: support.findForIntent,
      }),
      ...extraHandlers,
    ],
  });
}
