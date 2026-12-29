/** The address of a public page's picture: /s/<token>/cover/<name>. */
export const coverPath = (token: string, name: string) => `/s/${token}/cover/${name}`;

export const isCoverPath = (path: string) => /^\/s\/[^/]+\/cover\/[^/]+$/.test(path);
