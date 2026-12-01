const assert = require('node:assert/strict');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const Module = require('node:module');
const path = require('node:path');
const { after, before, beforeEach, test } = require('node:test');
const ts = require('typescript');
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require('@firebase/rules-unit-testing');
const {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} = require('firebase/firestore');

const projectId = 'demo-spartan-g-main-compat';
let testEnv;
const repositoryRoot = path.resolve(__dirname, '../..');

function loadAssessmentDraftModule() {
  const filename = path.join(repositoryRoot, 'packages/shared-services/src/services/assessment-draft.ts');
  const source = fsSync.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const { DraftConflict, saveDraftSnapshot } = loadAssessmentDraftModule();
let repositoryDb;
let repositoryUid;

function loadAssessmentResponseRepository() {
  const filename = path.join(repositoryRoot, 'packages/shared-services/src/repositories/assessment-response.repository.ts');
  const source = fsSync.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const originalLoad = Module._load;
  const firestoreSdk = require('firebase/firestore');
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  Module._load = function (request, parent, isMain) {
    if (parent && parent.filename === filename) {
      if (request === '@spartan-g/shared-types') {
        return { COLLECTIONS: { ASSESSMENT_RESPONSES: 'assessment_responses' } };
      }
      if (request === '../firebase/firestore') {
        return { ...firestoreSdk, getFirestoreDb: () => repositoryDb };
      }
      if (request === '../firebase/auth') {
        return { getFirebaseAuth: () => ({ currentUser: repositoryUid ? { uid: repositoryUid } : null }) };
      }
      if (request === './base.repository') {
        return {
          BaseRepository: class {
            constructor(collectionName) {
              this.collectionName = collectionName;
            }
            async getAll(constraints = []) {
              const collectionRef = firestoreSdk.collection(repositoryDb, this.collectionName);
              const target = constraints.length
                ? firestoreSdk.query(collectionRef, ...constraints)
                : firestoreSdk.query(collectionRef);
              const snapshot = await firestoreSdk.getDocs(target);
              return snapshot.docs.map((document) => ({ ...document.data(), id: document.id }));
            }
          },
        };
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    loaded._compile(compiled, filename);
  } finally {
    Module._load = originalLoad;
  }
  return loaded.exports.assessmentResponseRepository;
}

const assessmentResponseRepository = loadAssessmentResponseRepository();

function loadBookingWindowModule() {
  const filename = path.join(repositoryRoot, 'packages/shared-types/src/utils/booking-window.ts');
  const source = fsSync.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const bookingWindow = loadBookingWindowModule();

function loadAppointmentBookingClient() {
  const filename = path.join(repositoryRoot, 'packages/shared-services/src/services/appointment-booking.client.ts');
  const source = fsSync.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const originalLoad = Module._load;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  Module._load = function (request, parent, isMain) {
    if (parent && parent.filename === filename) {
      if (request === '@spartan-g/shared-types') return bookingWindow;
      if (request === '../firebase/app') return { getFirebaseApp: () => null };
      if (request === '../firebase/firestore') return { getFirestoreDb: () => null };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    loaded._compile(compiled, filename);
  } finally {
    Module._load = originalLoad;
  }
  return loaded.exports;
}

const { bookAppointmentClient, acceptAppointmentClient } = loadAppointmentBookingClient();

function loadAppointmentServiceAndRepository() {
  const firestoreSdk = require('firebase/firestore');
  const firestoreAdapter = { ...firestoreSdk, getFirestoreDb: () => repositoryDb };
  class PermissionError extends Error {
    constructor() {
      super('You do not have permission to perform this action');
      this.name = 'PermissionError';
    }
  }
  class RepositoryError extends Error {}
  const permissions = {
    BOOK_APPOINTMENTS: 'book_appointments',
    MANAGE_APPOINTMENTS: 'manage_appointments',
  };
  const sharedTypes = {
    COLLECTIONS: { APPOINTMENTS: 'appointments', NOTIFICATIONS: 'notifications' },
    PERMISSIONS: permissions,
    PermissionError,
    RepositoryError,
    hasPermission(role, permission) {
      if (permission === permissions.BOOK_APPOINTMENTS) return role === 'student' || role === 'super_admin';
      if (permission === permissions.MANAGE_APPOINTMENTS) return role === 'facilitator' || role === 'super_admin';
      return false;
    },
    isSameWeek: () => true,
    startOfWeek: (date) => date,
  };
  function loadModule(filename, dependencies) {
    const source = fsSync.readFileSync(filename, 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
      },
    }).outputText;
    const originalLoad = Module._load;
    const loaded = new Module(filename, module);
    loaded.filename = filename;
    loaded.paths = Module._nodeModulePaths(path.dirname(filename));
    Module._load = function (request, parent, isMain) {
      if (parent && parent.filename === filename && Object.hasOwn(dependencies, request)) {
        return dependencies[request];
      }
      return originalLoad.call(this, request, parent, isMain);
    };
    try {
      loaded._compile(compiled, filename);
    } finally {
      Module._load = originalLoad;
    }
    return loaded.exports;
  }

  const baseFilename = path.join(repositoryRoot, 'packages/shared-services/src/repositories/base.repository.ts');
  const baseRepository = loadModule(baseFilename, {
    '@spartan-g/shared-types': sharedTypes,
    '../firebase/firestore': firestoreAdapter,
  });
  const repositoryFilename = path.join(repositoryRoot, 'packages/shared-services/src/repositories/appointment.repository.ts');
  const repository = loadModule(repositoryFilename, {
    '@spartan-g/shared-types': sharedTypes,
    '../firebase/firestore': firestoreAdapter,
    './base.repository': baseRepository,
  });
  const serviceFilename = path.join(repositoryRoot, 'packages/shared-services/src/services/appointment.service.ts');
  const service = loadModule(serviceFilename, {
    '@spartan-g/shared-types': sharedTypes,
    '../firebase/firestore': firestoreAdapter,
    '../repositories/appointment.repository': repository,
    '../repositories/work-hours.repository': { workHoursRepository: {} },
    '../repositories/notification.repository': { notificationRepository: {} },
    './appointment-booking.client': {
      bookAppointmentClient: (input) => bookAppointmentClient(input, repositoryDb, input.studentId),
      acceptAppointmentClient: (appointmentId) => acceptAppointmentClient(appointmentId, repositoryDb, repositoryUid),
    },
  });
  return {
    appointmentRepository: repository.appointmentRepository,
    appointmentService: service.appointmentService,
  };
}

const { appointmentRepository, appointmentService } = loadAppointmentServiceAndRepository();

before(async () => {
  const rulesPath = process.env.FIRESTORE_RULES_PATH;
  if (!rulesPath) {
    throw new Error('Set FIRESTORE_RULES_PATH to a copy of origin/main firestore.rules.');
  }
  const rules = await fs.readFile(path.resolve(rulesPath), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

async function seed(data) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [collectionName, id, value] of data) {
      await setDoc(doc(db, collectionName, id), value);
    }
  });
}

function futureSlot(offsetMs = 60 * 60 * 1000) {
  const slotMs = Math.ceil((Date.now() + offsetMs) / 1_800_000) * 1_800_000;
  return Timestamp.fromMillis(slotMs);
}

function activeAppointmentFixture({
  appointmentId = 'appointment-a',
  studentId = 'student-a',
  facilitatorId = 'facilitator-a',
  status = 'requested',
  scheduledAt = futureSlot(),
} = {}) {
  const firstSlot = Math.floor(scheduledAt.toMillis() / 1_800_000);
  const reservations = [
    { id: `f_${facilitatorId}_${firstSlot}`, kind: 'f', participantId: facilitatorId, slot: firstSlot },
    { id: `f_${facilitatorId}_${firstSlot + 1}`, kind: 'f', participantId: facilitatorId, slot: firstSlot + 1 },
    { id: `s_${studentId}_${firstSlot}`, kind: 's', participantId: studentId, slot: firstSlot },
    { id: `s_${studentId}_${firstSlot + 1}`, kind: 's', participantId: studentId, slot: firstSlot + 1 },
  ];
  return [
    ['users', studentId, { uid: studentId, role: 'student', isActive: true, campus: 'Lipa' }],
    ['users', facilitatorId, { uid: facilitatorId, role: 'facilitator', isActive: true }],
    ['appointment_booking_config', 'spark', { version: 1, availabilityVersion: 1 }],
    ['appointments', appointmentId, {
      studentId,
      facilitatorId,
      scheduledAt,
      durationMinutes: 60,
      status,
      notifyBeforeMinutes: 30,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
    ['appointment_availability', appointmentId, {
      facilitatorId,
      scheduledAt,
      durationMinutes: 60,
      status,
    }],
    ...reservations.map(({ id, ...reservation }) => [
      'appointment_reservations',
      id,
      { ...reservation, appointmentId },
    ]),
  ];
}

test('mobile signup writes the accepted student and initial profile shapes', async () => {
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  await assertSucceeds(setDoc(doc(studentDb, 'users', 'student-a'), {
    uid: 'student-a',
    email: 'student@example.test',
    displayName: 'Student A',
    role: 'student',
    campus: 'Lipa',
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(studentDb, 'profiles', 'student-a'), {
    uid: 'student-a',
    campus: 'Lipa',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));

  await assertFails(setDoc(doc(studentDb, 'users', 'self-admin'), {
    uid: 'self-admin',
    email: 'admin@example.test',
    displayName: 'Self Admin',
    role: 'super_admin',
    campus: 'Lipa',
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(studentDb, 'users', 'student-a'), {
    role: 'facilitator',
    updatedAt: serverTimestamp(),
  }));
});

test('assessment start, draft save, resume, and missing override query succeed', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['assessments', 'assessment-a', { isPublished: true, maxAttempts: 3 }],
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertSucceeds(getDoc(doc(studentDb, 'assessments', 'assessment-a')));
  const overrideQuery = await assertSucceeds(getDocs(query(
    collection(studentDb, 'assessment_overrides'),
    where('assessmentId', '==', 'assessment-a'),
    where('studentId', '==', 'student-a'),
  )));
  assert.equal(overrideQuery.empty, true);

  const attemptRef = doc(studentDb, 'assessment_attempts', 'assessment-a_student-a_1');
  const createAttempt = (marker) => runTransaction(studentDb, async (transaction) => {
    transaction.set(attemptRef, {
      id: marker,
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      answers: [],
      status: 'in_progress',
      startedAt: serverTimestamp(),
      attemptNumber: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  await assertSucceeds(createAttempt(doc(collection(studentDb, 'assessment_attempts')).id));
  await assertSucceeds(getDocs(query(
    collection(studentDb, 'assessment_attempts'),
    where('assessmentId', '==', 'assessment-a'),
    where('studentId', '==', 'student-a'),
    where('status', '==', 'in_progress'),
  )));
  await assertSucceeds(updateDoc(attemptRef, {
    answers: [
      { questionId: 'q1', value: '2', answeredAt: Timestamp.now() },
      { questionId: 'q2', value: '0', answeredAt: Timestamp.now() },
    ],
    updatedAt: serverTimestamp(),
  }));
  const resumed = await assertSucceeds(getDoc(doc(studentDb, 'assessment_attempts', 'assessment-a_student-a_1')));
  assert.deepEqual(
    Object.fromEntries(resumed.data().answers.map((answer) => [answer.questionId, answer.value])),
    { q1: '2', q2: '0' },
  );
  assert.equal(Object.hasOwn(resumed.data(), 'draftRevision'), false);
  await assertFails(createAttempt(doc(collection(studentDb, 'assessment_attempts')).id));
  const afterDuplicate = await assertSucceeds(getDoc(attemptRef));
  assert.deepEqual(
    Object.fromEntries(afterDuplicate.data().answers.map((answer) => [answer.questionId, answer.value])),
    { q1: '2', q2: '0' },
  );
  const resumedAfterRace = await assertSucceeds(getDocs(query(
    collection(studentDb, 'assessment_attempts'),
    where('assessmentId', '==', 'assessment-a'),
    where('studentId', '==', 'student-a'),
    where('status', '==', 'in_progress'),
  )));
  assert.equal(resumedAfterRace.size, 1);
  assert.equal(resumedAfterRace.docs[0].id, attemptRef.id);
});

test('an in-session answer snapshot advances the baseline before the submit snapshot', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['assessment_attempts', 'assessment-a_student-a_1', {
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      answers: [
        { questionId: 'q1', value: '0', answeredAt: Timestamp.now() },
        { questionId: 'q2', value: '0', answeredAt: Timestamp.now() },
      ],
      status: 'in_progress',
      startedAt: Timestamp.now(),
      attemptNumber: 1,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const attemptId = 'assessment-a_student-a_1';
  const loaded = await assertSucceeds(getDoc(doc(studentDb, 'assessment_attempts', attemptId)));
  let baseline = loaded.data().answers.map(({ questionId, value }) => ({ questionId, value }));

  baseline = await saveDraftSnapshot(
    studentDb,
    attemptId,
    'student-a',
    [{ questionId: 'q1', value: '1' }, { questionId: 'q2', value: '0' }],
    baseline,
    () => true,
  );
  baseline = await saveDraftSnapshot(
    studentDb,
    attemptId,
    'student-a',
    [{ questionId: 'q1', value: '1' }, { questionId: 'q2', value: '2' }],
    baseline,
    () => true,
  );

  const submitted = await assertSucceeds(getDoc(doc(studentDb, 'assessment_attempts', attemptId)));
  assert.deepEqual(
    Object.fromEntries(submitted.data().answers.map(({ questionId, value }) => [questionId, value])),
    { q1: '1', q2: '2' },
  );
  assert.deepEqual(
    baseline.map(({ questionId, value }) => ({ questionId, value })),
    [{ questionId: 'q1', value: '1' }, { questionId: 'q2', value: '2' }],
  );
});

test('stale assessment snapshot from a second client is rejected', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['assessment_attempts', 'assessment-a_student-a_1', {
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      answers: [{ questionId: 'q1', value: '0', answeredAt: Timestamp.now() }],
      status: 'in_progress',
      startedAt: Timestamp.now(),
      attemptNumber: 1,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const firstClient = testEnv.authenticatedContext('student-a').firestore();
  const secondClient = testEnv.authenticatedContext('student-a').firestore();
  const baseline = [{ questionId: 'q1', value: '0' }];

  const savedByFirst = await saveDraftSnapshot(
    firstClient,
    'assessment-a_student-a_1',
    'student-a',
    [{ questionId: 'q1', value: '1' }],
    baseline,
    () => true,
  );
  assert.deepEqual(savedByFirst.map(({ questionId, value }) => ({ questionId, value })), [
    { questionId: 'q1', value: '1' },
  ]);

  await assert.rejects(
    saveDraftSnapshot(
      secondClient,
      'assessment-a_student-a_1',
      'student-a',
      [{ questionId: 'q1', value: '2' }],
      baseline,
      () => true,
    ),
    (error) => error instanceof DraftConflict && error.code === 'draft-conflict',
  );
});

test('student and assigned facilitator response queries are scoped to one student', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['users', 'student-b', { uid: 'student-b', role: 'student', isActive: true }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['users', 'facilitator-b', { uid: 'facilitator-b', role: 'facilitator', isActive: true }],
    ['facilitator_student_links', 'facilitator-a_student-a', {
      facilitatorId: 'facilitator-a',
      studentId: 'student-a',
      status: 'accepted',
      requestedAt: Timestamp.now(),
    }],
    ['assessment_responses', 'response-a', {
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      questionId: 'q1',
      value: '1',
    }],
    ['assessment_responses', 'response-b', {
      assessmentId: 'assessment-a',
      studentId: 'student-b',
      questionId: 'q1',
      value: '2',
    }],
  ]);

  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const assignedFacilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();
  const unassignedFacilitatorDb = testEnv.authenticatedContext('facilitator-b').firestore();

  repositoryDb = studentDb;
  repositoryUid = 'student-a';
  const ownResponses = await assertSucceeds(assessmentResponseRepository.getByAssessment('assessment-a'));
  assert.equal(ownResponses.length, 1);
  await assertFails(assessmentResponseRepository.getByAssessmentForFacilitator('assessment-a', 'student-b'));

  repositoryDb = assignedFacilitatorDb;
  repositoryUid = 'facilitator-a';
  const assignedResponses = await assertSucceeds(
    assessmentResponseRepository.getByAssessmentForFacilitator('assessment-a', 'student-a'),
  );
  assert.equal(assignedResponses.length, 1);

  repositoryDb = unassignedFacilitatorDb;
  repositoryUid = 'facilitator-b';
  await assertFails(assessmentResponseRepository.getByAssessmentForFacilitator('assessment-a', 'student-a'));
});

test('two students competing for the same appointment slot yield exactly one booking', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true, campus: 'Lipa' }],
    ['users', 'student-b', { uid: 'student-b', role: 'student', isActive: true, campus: 'Lipa' }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['appointment_booking_config', 'spark', { version: 1, availabilityVersion: 1 }],
  ]);
  const scheduledAt = futureSlot().toDate();
  const studentADb = testEnv.authenticatedContext('student-a').firestore();
  const studentBDb = testEnv.authenticatedContext('student-b').firestore();
  const results = await Promise.allSettled([
    bookAppointmentClient({ studentId: 'student-a', facilitatorId: 'facilitator-a', scheduledAt, durationMinutes: 60 }, studentADb, 'student-a'),
    bookAppointmentClient({ studentId: 'student-b', facilitatorId: 'facilitator-a', scheduledAt, durationMinutes: 60 }, studentBDb, 'student-b'),
  ]);
  const successes = results.filter((result) => result.status === 'fulfilled');
  const failures = results.filter((result) => result.status === 'rejected');
  assert.equal(successes.length, 1);
  assert.equal(failures.length, 1);
  assert.match(failures[0].reason.message, /time may already be booked/i);
});

test("a student can read their appointment but not another student's appointment", async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['users', 'student-b', { uid: 'student-b', role: 'student', isActive: true }],
    ['appointments', 'appointment-a', {
      studentId: 'student-a',
      facilitatorId: 'facilitator-a',
      scheduledAt: futureSlot(),
      durationMinutes: 60,
      status: 'requested',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const studentADb = testEnv.authenticatedContext('student-a').firestore();
  const studentBDb = testEnv.authenticatedContext('student-b').firestore();
  await assertSucceeds(getDoc(doc(studentADb, 'appointments', 'appointment-a')));
  await assertFails(getDoc(doc(studentBDb, 'appointments', 'appointment-a')));
});

test('a reschedule keeps the appointment ID and atomically moves its reserved slot', async () => {
  const oldScheduledAt = futureSlot().toDate();
  const newScheduledAt = futureSlot(3 * 60 * 60 * 1000).toDate();
  const oldFirstSlot = Math.floor(oldScheduledAt.getTime() / 1_800_000);
  const oldReservations = [
    { id: `f_facilitator-a_${oldFirstSlot}`, kind: 'f', participantId: 'facilitator-a', slot: oldFirstSlot },
    { id: `f_facilitator-a_${oldFirstSlot + 1}`, kind: 'f', participantId: 'facilitator-a', slot: oldFirstSlot + 1 },
    { id: `s_student-a_${oldFirstSlot}`, kind: 's', participantId: 'student-a', slot: oldFirstSlot },
    { id: `s_student-a_${oldFirstSlot + 1}`, kind: 's', participantId: 'student-a', slot: oldFirstSlot + 1 },
  ];
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['appointment_booking_config', 'spark', { version: 1, availabilityVersion: 1 }],
    ['appointments', 'appointment-a', {
      studentId: 'student-a',
      facilitatorId: 'facilitator-a',
      scheduledAt: Timestamp.fromDate(oldScheduledAt),
      durationMinutes: 60,
      status: 'reschedule_requested',
      rescheduleReason: 'Please choose another time.',
      rescheduleRequestedAt: Timestamp.now(),
      notifyBeforeMinutes: 30,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
    ['appointment_availability', 'appointment-a', {
      facilitatorId: 'facilitator-a',
      scheduledAt: Timestamp.fromDate(oldScheduledAt),
      durationMinutes: 60,
      status: 'reschedule_requested',
    }],
    ...oldReservations.map(({ id, ...reservation }) => [
      'appointment_reservations',
      id,
      { ...reservation, appointmentId: 'appointment-a' },
    ]),
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertSucceeds(bookAppointmentClient({
    appointmentId: 'appointment-a',
    studentId: 'student-a',
    scheduledAt: newScheduledAt,
    durationMinutes: 60,
  }, studentDb, 'student-a'));
  const updated = await assertSucceeds(getDoc(doc(studentDb, 'appointments', 'appointment-a')));
  assert.equal(updated.data().status, 'requested');
  assert.equal(updated.data().scheduledAt.toMillis(), newScheduledAt.getTime());
  const projection = await assertSucceeds(getDoc(doc(studentDb, 'appointment_availability', 'appointment-a')));
  assert.equal(projection.data().scheduledAt.toMillis(), newScheduledAt.getTime());
});

test('facilitator acceptance atomically updates the appointment, link, projection, and conversation', async () => {
  const scheduledAt = futureSlot();
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['appointment_booking_config', 'spark', { version: 1, availabilityVersion: 1 }],
    ['appointments', 'appointment-a', {
      studentId: 'student-a',
      facilitatorId: 'facilitator-a',
      scheduledAt,
      durationMinutes: 60,
      status: 'requested',
      notifyBeforeMinutes: 30,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
    ['appointment_availability', 'appointment-a', {
      facilitatorId: 'facilitator-a',
      scheduledAt,
      durationMinutes: 60,
      status: 'requested',
    }],
  ]);
  const facilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();

  await assertSucceeds(acceptAppointmentClient('appointment-a', facilitatorDb, 'facilitator-a'));
  const appointment = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointments', 'appointment-a')));
  assert.equal(appointment.data().status, 'accepted');
  const projection = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointment_availability', 'appointment-a')));
  assert.equal(projection.data().status, 'accepted');

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    const link = await getDoc(doc(adminDb, 'facilitator_student_links', 'facilitator-a_student-a'));
    const conversation = await getDoc(doc(adminDb, 'conversations', 'facilitator-a_student-a'));
    assert.equal(link.data().status, 'accepted');
    assert.equal(link.data().appointmentId, 'appointment-a');
    assert.deepEqual(conversation.data().participantIds, ['facilitator-a', 'student-a']);
    assert.equal(conversation.data().unreadCount && Object.keys(conversation.data().unreadCount).length, 0);
  });
});

test('student cancellation of a requested appointment updates the projection through the service', async () => {
  const scheduledAt = futureSlot();
  await seed(activeAppointmentFixture({ scheduledAt }));
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  repositoryDb = studentDb;

  await assertSucceeds(appointmentService.cancelAppointment('appointment-a', 'student', 'student-a'));
  const appointment = await assertSucceeds(getDoc(doc(studentDb, 'appointments', 'appointment-a')));
  const projection = await assertSucceeds(getDoc(doc(studentDb, 'appointment_availability', 'appointment-a')));
  assert.equal(appointment.data().status, 'cancelled');
  assert.equal(projection.data().status, 'cancelled');
});

test('student cannot cancel an accepted appointment and receives the counselor-contact message', async () => {
  const scheduledAt = futureSlot();
  await seed(activeAppointmentFixture({ status: 'accepted', scheduledAt }));
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  repositoryDb = studentDb;

  await assert.rejects(
    appointmentService.cancelAppointment('appointment-a', 'student', 'student-a'),
    /To cancel an accepted appointment, please contact your counselor\./,
  );
  await assert.rejects(
    appointmentRepository.update('appointment-a', { status: 'cancelled', cancellationReason: 'Student requested cancellation' }),
    (error) => error.code === 'permission-denied',
  );
  const appointment = await assertSucceeds(getDoc(doc(studentDb, 'appointments', 'appointment-a')));
  assert.equal(appointment.data().status, 'accepted');
});

test('facilitator decline cancels a requested appointment through the service', async () => {
  const scheduledAt = futureSlot();
  await seed(activeAppointmentFixture({ scheduledAt }));
  const facilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();
  repositoryDb = facilitatorDb;

  await assertSucceeds(appointmentService.cancelAppointment(
    'appointment-a',
    'facilitator',
    'facilitator-a',
    'Declined by facilitator',
  ));
  const appointment = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointments', 'appointment-a')));
  const projection = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointment_availability', 'appointment-a')));
  assert.equal(appointment.data().status, 'cancelled');
  assert.equal(appointment.data().cancellationReason, 'Declined by facilitator');
  assert.equal(projection.data().status, 'cancelled');
});

test('facilitator can request a reschedule through the service and projection update', async () => {
  const scheduledAt = futureSlot();
  await seed(activeAppointmentFixture({ scheduledAt }));
  const facilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();
  repositoryDb = facilitatorDb;

  await assertSucceeds(appointmentService.requestReschedule(
    'appointment-a',
    'facilitator-a',
    'Schedule conflict',
    'facilitator',
  ));
  const appointment = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointments', 'appointment-a')));
  const projection = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointment_availability', 'appointment-a')));
  assert.equal(appointment.data().status, 'reschedule_requested');
  assert.equal(appointment.data().rescheduleReason, 'Schedule conflict');
  assert.equal(projection.data().status, 'reschedule_requested');
});

test('facilitator can complete an accepted appointment through the service', async () => {
  const scheduledAt = futureSlot();
  await seed(activeAppointmentFixture({ status: 'accepted', scheduledAt }));
  const facilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();
  repositoryDb = facilitatorDb;

  await assertSucceeds(appointmentService.completeAppointment(
    'appointment-a',
    'facilitator-a',
    'Completed',
    'facilitator',
  ));
  const appointment = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointments', 'appointment-a')));
  const projection = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointment_availability', 'appointment-a')));
  assert.equal(appointment.data().status, 'completed');
  assert.equal(appointment.data().outcomeNotes, 'Completed');
  assert.equal(projection.data().status, 'completed');
});

test('facilitator can cancel an accepted appointment and another student can rebook its slot', async () => {
  const scheduledAt = futureSlot();
  await seed([
    ...activeAppointmentFixture({ status: 'accepted', scheduledAt }),
    ['users', 'student-b', { uid: 'student-b', role: 'student', isActive: true, campus: 'Lipa' }],
  ]);
  const facilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();
  repositoryDb = facilitatorDb;

  await assertSucceeds(appointmentService.cancelAppointment(
    'appointment-a',
    'facilitator',
    'facilitator-a',
    'Cancelled by facilitator',
  ));
  const cancelled = await assertSucceeds(getDoc(doc(facilitatorDb, 'appointments', 'appointment-a')));
  assert.equal(cancelled.data().status, 'cancelled');

  const studentDb = testEnv.authenticatedContext('student-b').firestore();
  repositoryDb = studentDb;
  const newAppointmentId = await appointmentService.requestAppointment({
    studentId: 'student-b',
    facilitatorId: 'facilitator-a',
    scheduledAt: scheduledAt.toDate(),
    durationMinutes: 60,
  }, 'student');
  const rebooked = await assertSucceeds(getDoc(doc(studentDb, 'appointments', newAppointmentId)));
  assert.equal(rebooked.data().studentId, 'student-b');
  assert.equal(rebooked.data().scheduledAt.toMillis(), scheduledAt.toMillis());
});

test('mobile writes to overrides and mobile-only persistence follow main-rule denials', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['student_gardens', 'student-a', {
      studentId: 'student-a',
      level: 1,
      xp: 0,
      seeds: 0,
      streakCount: 0,
      lastCheckInDate: '',
      lastWateredDate: '',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const facilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    const saved = await getDoc(doc(adminDb, 'student_gardens', 'student-a'));
    assert.equal(saved.exists(), true);
    assert.equal(saved.data().studentId, 'student-a');
  });
  await assertSucceeds(getDoc(doc(studentDb, 'users', 'student-a')));
  await assertSucceeds(getDoc(doc(studentDb, 'student_gardens', 'student-a')));
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await deleteDoc(doc(context.firestore(), 'student_gardens', 'student-a'));
  });
  await assertSucceeds(getDoc(doc(studentDb, 'student_gardens', 'student-a')));
  await assertFails(setDoc(doc(studentDb, 'student_gardens', 'student-a'), {
    studentId: 'student-a',
    level: 1,
    xp: 0,
    seeds: 0,
    streakCount: 0,
    lastCheckInDate: '',
    lastWateredDate: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(getDoc(doc(studentDb, 'forest_notes', 'attempt-a')));
  await assertFails(setDoc(doc(studentDb, 'forest_notes', 'attempt-a'), {
    studentId: 'student-a',
    attemptId: 'attempt-a',
    note: 'Personal reflection',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(getDoc(doc(studentDb, 'assistant_usage', 'student-a')));
  await assertFails(setDoc(doc(studentDb, 'assistant_usage', 'student-a'), {
    studentId: 'student-a',
    date: new Date().toISOString().slice(0, 10),
    count: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(facilitatorDb, 'assessment_overrides', 'assessment-a_student-a'), {
    assessmentId: 'assessment-a',
    studentId: 'student-a',
    maxAttemptsOverride: 2,
    grantedBy: 'facilitator-a',
    grantedAt: serverTimestamp(),
    reason: 'Approved',
  }));
  await assertFails(setDoc(doc(facilitatorDb, 'assessment_ai_summaries', 'attempt-a'), {
    studentId: 'student-a',
    summary: 'Summary text',
    createdAt: serverTimestamp(),
  }));
});
