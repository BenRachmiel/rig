/** The address of a public page. */
export const pagePath = (token: string) => `/s/${token}`;

/** The address of one of its pictures: /s/<token>/cover/<name>. */
export const coverPath = (token: string, name: string) => `${pagePath(token)}/cover/${name}`;

export const isCoverPath = (path: string) => /^\/s\/[^/]+\/cover\/[^/]+$/.test(path);
