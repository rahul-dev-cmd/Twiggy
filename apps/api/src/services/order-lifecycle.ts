import type { OrderStatus } from '@twiggy/shared';

export const LIFECYCLE_STAGES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];

export interface StageDurationsSec {
  placedSec: number;
  acceptedSec: number;
  preparingSec: number;
  outForDeliverySec: number;
}

export interface StageTransition {
  status: LifecycleStage;
  at: Date;
  note: string;
}

const STAGE_NOTES: Record<LifecycleStage, string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'Restaurant accepted the order',
  PREPARING: 'Kitchen is preparing your order',
  OUT_FOR_DELIVERY: 'Order picked up and out for delivery',
  DELIVERED: 'Order delivered',
};

function getCumulativeThresholdsMs(durations: StageDurationsSec): Array<{
  status: LifecycleStage;
  offsetMs: number;
}> {
  const acceptedMs = durations.placedSec * 1000;
  const preparingMs = acceptedMs + durations.acceptedSec * 1000;
  const outForDeliveryMs = preparingMs + durations.preparingSec * 1000;
  const deliveredMs = outForDeliveryMs + durations.outForDeliverySec * 1000;

  return [
    { status: 'PLACED', offsetMs: 0 },
    { status: 'ACCEPTED', offsetMs: acceptedMs },
    { status: 'PREPARING', offsetMs: preparingMs },
    { status: 'OUT_FOR_DELIVERY', offsetMs: outForDeliveryMs },
    { status: 'DELIVERED', offsetMs: deliveredMs },
  ];
}

export function computeExpectedStatus(
  createdAt: Date,
  now: Date,
  durations: StageDurationsSec,
): LifecycleStage {
  const elapsedMs = Math.max(0, now.getTime() - createdAt.getTime());
  const thresholds = getCumulativeThresholdsMs(durations);

  let current: LifecycleStage = 'PLACED';
  for (const step of thresholds) {
    if (elapsedMs >= step.offsetMs) {
      current = step.status;
    }
  }
  return current;
}

/**
 * Returns every stage entered after `currentStatus` based on elapsed time since `createdAt`.
 * CANCELLED and DELIVERED are terminal and never advance.
 */
export function getPendingStageTransitions(
  currentStatus: OrderStatus,
  createdAt: Date,
  now: Date,
  durations: StageDurationsSec,
): StageTransition[] {
  if (currentStatus === 'CANCELLED' || currentStatus === 'DELIVERED') {
    return [];
  }

  const currentIndex = LIFECYCLE_STAGES.indexOf(currentStatus);
  const expectedStatus = computeExpectedStatus(createdAt, now, durations);
  const expectedIndex = LIFECYCLE_STAGES.indexOf(expectedStatus);

  if (expectedIndex <= currentIndex) {
    return [];
  }

  const thresholds = getCumulativeThresholdsMs(durations);
  const transitions: StageTransition[] = [];
  for (let i = currentIndex + 1; i <= expectedIndex; i += 1) {
    const step = thresholds[i]!;
    transitions.push({
      status: step.status,
      at: new Date(createdAt.getTime() + step.offsetMs),
      note: STAGE_NOTES[step.status],
    });
  }

  return transitions;
}

/** Cancelling is allowed only before OUT_FOR_DELIVERY (PLACED, ACCEPTED, PREPARING). */
export function isOrderCancellable(status: OrderStatus): boolean {
  return status === 'PLACED' || status === 'ACCEPTED' || status === 'PREPARING';
}
