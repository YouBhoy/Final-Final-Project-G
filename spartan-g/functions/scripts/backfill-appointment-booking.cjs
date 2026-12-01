#!/usr/bin/env node

const { applicationDefault, getApps, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const HALF_HOUR_MS = 30 * 60 * 1000;
const ACTIVE_STATUSES = new Set(['requested', 'accepted']);
const BATCH_SIZE = 400;
const APPLY = process.argv.includes('--apply');
const DRY_RUN = process.argv.includes('--dry-run') || !APPLY;
const invalidArguments = process.argv.slice(2).filter((arg) => !['--apply', '--dry-run'].includes(arg));

if (invalidArguments.length || (APPLY && DRY_RUN)) {
  throw new Error('Use either --dry-run (the default) or --apply.');
}

const app = getApps()[0] || initializeApp({ credential: applicationDefault() });
const db = getFirestore(app);
const configRef = db.doc('appointment_booking_config/spark');

function isTimestamp(value) {
  return value !== null && typeof value === 'object' && typeof value.toMillis === 'function';
}

async function getActiveAppointments() {
  const snapshot = await db.collection('appointments')
    .where('status', 'in', [...ACTIVE_STATUSES])
    .get();
  return snapshot.docs;
}

function buildPlan(appointments) {
  const projections = [];
  const reservations = [];
  const reservationOwners = new Map();
  let invalidCount = 0;
  let collisionCount = 0;

  for (const appointmentDoc of appointments) {
    const appointment = appointmentDoc.data();
    const { studentId, facilitatorId, scheduledAt, durationMinutes, status } = appointment;
    if (!ACTIVE_STATUSES.has(status) || typeof studentId !== 'string' || !studentId
      || typeof facilitatorId !== 'string' || !facilitatorId || !isTimestamp(scheduledAt)
      || durationMinutes !== 60 || scheduledAt.toMillis() % HALF_HOUR_MS !== 0) {
      invalidCount += 1;
      continue;
    }

    const appointmentId = appointmentDoc.id;
    const firstSlot = scheduledAt.toMillis() / HALF_HOUR_MS;
    projections.push({
      ref: db.doc(`appointment_availability/${appointmentId}`),
      data: { facilitatorId, scheduledAt, durationMinutes, status },
    });

    for (const [kind, participantId] of [['f', facilitatorId], ['s', studentId]]) {
      for (const slot of [firstSlot, firstSlot + 1]) {
        const id = `${kind}_${participantId}_${slot}`;
        const previousOwner = reservationOwners.get(id);
        if (previousOwner && previousOwner !== appointmentId) collisionCount += 1;
        reservationOwners.set(id, appointmentId);
        reservations.push({
          id,
          appointmentId,
          slot,
          ref: db.doc(`appointment_reservations/${id}`),
          data: { kind, participantId, slot, appointmentId },
        });
      }
    }
  }

  return { projections, reservations, reservationOwners, invalidCount, collisionCount };
}

async function countExistingConflicts(plan) {
  const refs = [...plan.reservations.map((reservation) => reservation.ref)];
  const existingReservations = [];
  for (let offset = 0; offset < refs.length; offset += 100) {
    existingReservations.push(...await db.getAll(...refs.slice(offset, offset + 100)));
  }

  const activeAppointmentIds = new Set(plan.reservations.map((reservation) => reservation.appointmentId));
  const oldAppointmentIds = [...new Set(existingReservations
    .filter((snapshot) => snapshot.exists())
    .map((snapshot) => snapshot.data().appointmentId)
    .filter((id) => typeof id === 'string' && !activeAppointmentIds.has(id)))];
  const oldAppointmentRefs = oldAppointmentIds.map((id) => db.doc(`appointments/${id}`));
  const oldAppointments = new Map();
  for (let offset = 0; offset < oldAppointmentRefs.length; offset += 100) {
    const snapshots = await db.getAll(...oldAppointmentRefs.slice(offset, offset + 100));
    for (const snapshot of snapshots) oldAppointments.set(snapshot.id, snapshot.exists() ? snapshot.data() : null);
  }

  let conflicts = 0;
  const existingByPath = new Map(existingReservations.map((snapshot) => [snapshot.ref.path, snapshot]));
  for (const reservation of plan.reservations) {
    const existing = existingByPath.get(reservation.ref.path);
    if (!existing || !existing.exists() || existing.data().appointmentId === reservation.appointmentId) continue;

    const old = oldAppointments.get(existing.data().appointmentId);
    if (!old || !ACTIVE_STATUSES.has(old.status)) continue;
    if (!isTimestamp(old.scheduledAt) || typeof old.durationMinutes !== 'number') {
      conflicts += 1;
      continue;
    }
    const slotStart = reservation.slot * HALF_HOUR_MS;
    const oldStart = old.scheduledAt.toMillis();
    const oldEnd = oldStart + old.durationMinutes * 60 * 1000;
    if (oldStart < slotStart + HALF_HOUR_MS && oldEnd > slotStart) conflicts += 1;
  }
  return conflicts;
}

async function commitInBatches(writes) {
  for (let offset = 0; offset < writes.length; offset += BATCH_SIZE) {
    const batch = db.batch();
    for (const write of writes.slice(offset, offset + BATCH_SIZE)) {
      batch.set(write.ref, write.data, { merge: true });
    }
    await batch.commit();
  }
}

function assertSafePlan(plan, existingConflictCount) {
  if (plan.invalidCount || plan.collisionCount || existingConflictCount) {
    throw new Error(
      `Backfill stopped: ${plan.invalidCount} invalid active appointments, `
      + `${plan.collisionCount} overlapping active appointments, and `
      + `${existingConflictCount} conflicting existing reservations. No appointment details were logged.`,
    );
  }
}

async function report(plan, existingConflictCount) {
  console.log(JSON.stringify({
    mode: DRY_RUN ? 'dry-run' : 'apply',
    configPath: configRef.path,
    configFields: { version: 1, availabilityVersion: 1 },
    activeAppointments: plan.projections.length,
    projectionWrites: plan.projections.length,
    reservationWrites: plan.reservations.length,
    invalidActiveAppointments: plan.invalidCount,
    overlappingActiveAppointments: plan.collisionCount,
    conflictingExistingReservations: existingConflictCount,
  }, null, 2));
}

async function main() {
  if (DRY_RUN) {
    const plan = buildPlan(await getActiveAppointments());
    const existingConflictCount = await countExistingConflicts(plan);
    await report(plan, existingConflictCount);
    assertSafePlan(plan, existingConflictCount);
    console.log('Dry run only. Re-run with --apply to write the backfill.');
    return;
  }

  // Disable client booking before reading the final migration snapshot. If the
  // script stops partway through, booking remains safely disabled.
  await configRef.set({ version: 0, availabilityVersion: 0 }, { merge: true });
  const plan = buildPlan(await getActiveAppointments());
  const existingConflictCount = await countExistingConflicts(plan);
  await report(plan, existingConflictCount);
  assertSafePlan(plan, existingConflictCount);

  await commitInBatches([
    ...plan.projections,
    ...plan.reservations.map(({ ref, data }) => ({ ref, data })),
  ]);
  await configRef.set({ version: 1, availabilityVersion: 1 }, { merge: true });
  console.log('Backfill complete; booking config enabled.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Appointment backfill failed.');
  process.exitCode = 1;
});
