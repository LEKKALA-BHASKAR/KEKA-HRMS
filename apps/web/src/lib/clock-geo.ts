import "server-only";
import { resolveTimePolicy, fencesForEmployee } from "@keka/services";

/** What a clock-in form needs to know about the geo-fence, for its on-screen guidance. */
export interface ClockGeo {
  requireLocation: boolean;
  requireSelfie: boolean;
  maxAccuracyM: number;
  /** The workplaces the employee may clock in at; null when the policy does not check location. */
  fences: Array<{ name: string; lat: number; lng: number; radiusM: number }> | null;
}

type Policy = Awaited<ReturnType<typeof resolveTimePolicy>>;

/**
 * The employee's clock-in rules and fences. The fences only drive the hint
 * on screen ("inside Bengaluru HQ"); the server judges every punch itself.
 */
export async function clockGeo(employeeId: string, opts: { now?: Date; policy?: Policy } = {}): Promise<ClockGeo> {
  const policy = opts.policy ?? await resolveTimePolicy(employeeId, opts.now ?? new Date());
  const fences = policy.requireGeofence
    ? (await fencesForEmployee(employeeId, { shiftId: policy.defaultShiftId })).map(({ name, lat, lng, radiusM }) => ({ name, lat, lng, radiusM }))
    : null;
  return { requireLocation: policy.requireGeofence, requireSelfie: policy.requireSelfie, maxAccuracyM: policy.geofenceMaxAccuracyM, fences };
}
