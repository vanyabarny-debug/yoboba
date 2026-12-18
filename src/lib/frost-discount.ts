/** морозная скидка: до -30°C каждый градус мороза = 1%, ниже -30°C — 50% */
export function frost_discount(temp_c: number): number {
  const rounded = Math.round(temp_c);
  if (rounded >= 0) return 0;
  if (rounded < -30) return 50;
  return -rounded;
}
