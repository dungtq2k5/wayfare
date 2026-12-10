import { adminPlacesQr, adminToursQr, ownerPlacesQr } from '@wayfare/api-client';

/** The routes that print a sticker: an admin's Place or tour, or the owner's own venue (round 36). */
const STICKERS = { place: adminPlacesQr, tour: adminToursQr, owner: ownerPlacesQr };
export type Sticker = keyof typeof STICKERS;

/** The sticker's SVG, as the API prints it: the route answers an image, not JSON. */
export async function stickerSvg(sticker: Sticker, id: string): Promise<string> {
  return (await STICKERS[sticker](id)).text();
}
