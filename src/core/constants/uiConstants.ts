export type NotEnoughSpaceSurface = 'wall' | 'floor' | 'ceiling';
export const MSG_NOT_ENOUGH_SPACE = (surface: NotEnoughSpaceSurface = 'wall') =>
    `Not enough space on the ${surface} to copy this element`;
