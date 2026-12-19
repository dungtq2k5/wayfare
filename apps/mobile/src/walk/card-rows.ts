/**
 * The walk status card's rows, in reading order: the main row (title, heard count, Stop) first,
 * then what it says about the walk. The card draws them bottom-up, so the row with Stop is always
 * its bottom row: a note arriving ("Finding your position…") grows the card upward, and Stop never
 * moves from under a finger (round 27's §14).
 */
export const CARD_DIRECTION = 'column-reverse';

export type CardRow = 'main' | 'notes';

/** The rows a card shows: the notes (a problem, then offline) only when there is one. */
export function cardRows(hasNotes: boolean): CardRow[] {
  return hasNotes ? ['main', 'notes'] : ['main'];
}
