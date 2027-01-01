/** Words as they stand, for use in a pattern. @param {string} s */
export const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
