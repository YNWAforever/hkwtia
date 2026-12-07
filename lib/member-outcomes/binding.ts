import "server-only";

import {createMemberOutcomeStore} from "@/lib/db/repos/member-outcomes";
import {createMemberOutcomeService} from "@/lib/member-outcomes/service";

/** Production composition of the outcome service over the SQL store. */
export function createMemberOutcomeBinding() {
  return createMemberOutcomeService({store: createMemberOutcomeStore()});
}
