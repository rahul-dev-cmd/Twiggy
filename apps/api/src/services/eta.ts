import { DELIVERY_SPEED_KMH, EARTH_RADIUS_KM, MIN_TRAVEL_MINUTES } from '@twiggy/shared';

export interface Coordinates {
  lat: number;
  lng: number;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in km between two lat/lng coordinates using haversine. */
export function haversineDistanceKm(from: Coordinates, to: Coordinates): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Computes delivery travel time in minutes from distance using DELIVERY_SPEED_KMH (24 km/h)
 * with a floor of MIN_TRAVEL_MINUTES (5 minutes).
 */
export function computeTravelMinutes(from: Coordinates, to: Coordinates): number {
  const distanceKm = haversineDistanceKm(from, to);
  return Math.max(MIN_TRAVEL_MINUTES, Math.ceil((distanceKm / DELIVERY_SPEED_KMH) * 60));
}

export function computeDishEtaMinutes(prepMinutes: number, travelMinutes: number): number {
  return prepMinutes + travelMinutes;
}

/** Order ETA = max prep time across dishes in the order + distance-based travel time. */
export function computeOrderEtaMinutes(prepMinutesList: number[], travelMinutes: number): number {
  const maxPrep = prepMinutesList.length > 0 ? Math.max(...prepMinutesList) : 0;
  return maxPrep + travelMinutes;
}
