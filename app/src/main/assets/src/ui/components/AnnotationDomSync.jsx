/* Draws nothing: it listens to the stores of marks, notes, links and bookmarks and puts the marks on the page again. A
   component of its own, not a hook in App(): there every mark made would render all of App, and the 176 verses of Psalm
   119 with it. */

/**
 * @param {{
 *   screen: string,
 *   letterId: string | null,
 *   placeKey: string,
 *   studiesLoading?: boolean,
 *   noteSheetTarget: { groupId: string } | null,
 *   setNoteSheetTarget: (v: any) => void
 * }} props
 * @returns {null}
 */
export function AnnotationDomSync({ screen, letterId, placeKey, studiesLoading, noteSheetTarget, setNoteSheetTarget }) {
  useDomAnnotationSync({ screen, letterId, placeKey, studiesLoading, noteSheetTarget, setNoteSheetTarget });
  return null;
}
