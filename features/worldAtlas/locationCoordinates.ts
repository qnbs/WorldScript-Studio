/** Coordinates of a place in the writer's language (#1562). Reading never changes the stored values. */

/** Rounded for display only: six decimals are about ten centimetres on a globe the size of the Earth. */
export function formatDegrees(value: number, language: string): string {
  const options: Intl.NumberFormatOptions = { useGrouping: false, maximumFractionDigits: 6 };
  // Adding 0 turns -0 into 0, which would otherwise be shown as "-0".
  return `${new Intl.NumberFormat(language, options).format(value + 0)}°`;
}
