import {adminNavigationGroups, type InternalNavLinkConfig} from "@/config/internal-navigation";

/** One entry per visible admin navigation link, including in-page anchors. */
export const adminNavigationLinks: readonly InternalNavLinkConfig[] = adminNavigationGroups
  .reduce<InternalNavLinkConfig[]>((links, group) => [...links, ...group.links], []);
