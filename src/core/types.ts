export type Draw = { draw: number; date: string; numbers: number[]; additional: number };
export type DrawFile = { updatedAt: string; firstDraw: number; draws: Draw[] };

export const MIN_NUMBER = 1;
export const MAX_NUMBER = 49;
export const PICK_SIZE = 6;

/** First draw of the 6-of-49 format (9 Oct 2014). */
export const FIRST_49_DRAW = 2995;
export const FORMAT_CHANGE_DATE = '2014-10-07';
