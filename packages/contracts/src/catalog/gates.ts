/** What a Place's activation gate may still wait for (rdm-spec §1.6). */
export const PLACE_GATE_MISSING = ['en.text', 'en.audio', 'activation'] as const;

/** One of `PLACE_GATE_MISSING`. */
export type PlaceGateMissing = (typeof PLACE_GATE_MISSING)[number];

/** What a tour's gate may still wait for: its English text and the request (rdm-spec C-8). */
export const TOUR_GATE_MISSING = ['en.text', 'activation'] as const;

/** One of `TOUR_GATE_MISSING`. */
export type TourGateMissing = (typeof TOUR_GATE_MISSING)[number];
