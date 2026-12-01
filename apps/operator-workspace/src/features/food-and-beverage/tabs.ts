/** The four tabs of the screen, in the order they are drawn. Here, not beside the data reader, because the view draws them and a client file may not import a server-only module. */
export const FNB_TABS = ["pos", "kitchen", "menu", "plans"] as const;
export type FnbTab = (typeof FNB_TABS)[number];
