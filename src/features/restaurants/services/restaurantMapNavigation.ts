export const restaurantSelectionTargetZoom = 15;

export function getRestaurantSelectionZoom(currentZoom: number): number {
  return Math.max(currentZoom, restaurantSelectionTargetZoom);
}
