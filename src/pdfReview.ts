export type Mask = {
  page: number;
  x0: number;
  top: number;
  x1: number;
  bottom: number;
};

export function validateMasks(
  masks: readonly Mask[],
  width: number,
  height: number,
): void {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    masks.length > 10000
  )
    throw Error("Géométrie PDF invalide.");
  for (const mask of masks) {
    if (
      mask.page !== 1 ||
      ![mask.x0, mask.top, mask.x1, mask.bottom].every(Number.isFinite) ||
      !(0 <= mask.x0 && mask.x0 < mask.x1 && mask.x1 <= width) ||
      !(0 <= mask.top && mask.top < mask.bottom && mask.bottom <= height)
    )
      throw Error("Masque PDF invalide.");
  }
}

export function selectedMasks(
  masks: readonly Mask[],
  indices: readonly number[],
  width: number,
  height: number,
): Mask[] {
  validateMasks(masks, width, height);
  if (
    new Set(indices).size !== indices.length ||
    indices.some((i) => !Number.isInteger(i) || i < 0 || i >= masks.length)
  )
    throw Error("Sélection PDF invalide.");
  return indices.map((i) => ({ ...masks[i] }));
}
